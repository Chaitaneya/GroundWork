"""Gemini integration: embeddings, retrieval, and grounded generation.

Grounding layers (see docs/plan.md §3):
1. retrieval — the model only ever sees chunks from the user's own uploads
2. mandatory citations — the response schema requires source_chunk_ids
3. mechanical validation — items citing unknown chunks are rejected here
(4 and 5 — UI traceability and CI evals — live elsewhere.)
"""

import time
from typing import Literal

from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from sqlalchemy import Row, select
from sqlalchemy.orm import Session

from .config import settings
from .models import DocumentChunk, Document, Topic

PROMPT_VERSION = "v1"
RETRIEVAL_K = 12
EMBED_BATCH = 50


class AIConfigError(Exception):
    """AI features are not configured; message is user-facing."""


class AIOverloadedError(Exception):
    """Gemini is busy or out of quota, after retries; message is user-facing."""


_client: genai.Client | None = None
_fallback_client: genai.Client | None = None


def _new_client(api_key: str) -> genai.Client:
    # "gemini-flash-latest" exists only on v1beta. Google's library switched its
    # default to v1 in version 3.0, and one rebuild on Render took all AI
    # features down with it. So we name the address ourselves.
    return genai.Client(api_key=api_key, http_options=types.HttpOptions(api_version="v1beta"))


def get_client() -> genai.Client:
    global _client
    if not settings.gemini_api_key:
        raise AIConfigError(
            "This copy of GroundWork has no AI key yet. Add GEMINI_API_KEY to backend/.env."
        )
    if _client is None:
        _client = _new_client(settings.gemini_api_key)
    return _client


def _is_out_of_quota(exc: Exception) -> bool:
    """Our key is the problem — a different key can genuinely help."""
    text = str(exc)
    return any(m in text for m in ("429", "RESOURCE_EXHAUSTED", "quota"))


def _is_model_overloaded(exc: Exception) -> bool:
    """Google's side is the problem — swapping keys changes nothing, since
    every key queues for the same model. Only waiting helps."""
    text = str(exc)
    return "503" in text or "UNAVAILABLE" in text


SERVER_RETRIES = 2
RETRY_BACKOFF_SECONDS = (1.0, 2.5)


def with_fallback(call):
    """Run `call(client)`, handling the two failure modes differently.

    Out of quota (429) is specific to the API key, so the fallback key is
    worth trying. A 503 is Gemini itself being oversubscribed — retrying on
    a second key just makes the identical request and fails identically
    (which is exactly what the logs showed), so back off and retry the same
    client instead. These used to share one branch, which is why a busy
    model burned both keys and still failed.
    """
    global _fallback_client

    def _with_quota_fallback():
        try:
            return call(get_client())
        except AIConfigError:
            raise
        except Exception as exc:
            if not settings.gemini_api_key_fallback or not _is_out_of_quota(exc):
                raise
            if _fallback_client is None:
                _fallback_client = _new_client(settings.gemini_api_key_fallback)
            return call(_fallback_client)

    last: Exception | None = None
    for attempt in range(SERVER_RETRIES + 1):
        try:
            return _with_quota_fallback()
        except AIConfigError:
            raise
        except Exception as exc:
            last = exc
            if not _is_model_overloaded(exc) or attempt == SERVER_RETRIES:
                break
            time.sleep(RETRY_BACKOFF_SECONDS[attempt])

    if last is not None and (_is_model_overloaded(last) or _is_out_of_quota(last)):
        raise AIOverloadedError(
            "The free AI model we use is overloaded right now. Your files are fine. "
            "Try again in a minute. If it keeps happening, you can run GroundWork "
            "on your own computer with your own key: github.com/Chaitaneya/GroundWork"
        ) from last
    raise last if last is not None else RuntimeError("with_fallback made no attempt")


# ---------- embeddings ----------


def _embed(texts: list[str], task_type: str) -> list[list[float]]:
    vectors: list[list[float]] = []
    for i in range(0, len(texts), EMBED_BATCH):
        batch = texts[i : i + EMBED_BATCH]
        response = with_fallback(
            lambda client, batch=batch: client.models.embed_content(
                model=settings.embedding_model,
                contents=batch,
                config=types.EmbedContentConfig(
                    output_dimensionality=settings.embedding_dim,
                    task_type=task_type,
                ),
            )
        )
        vectors.extend([e.values for e in response.embeddings])
    return vectors


def embed_documents(texts: list[str]) -> list[list[float]]:
    return _embed(texts, "RETRIEVAL_DOCUMENT")


def embed_query(text: str) -> list[float]:
    return _embed([text], "RETRIEVAL_QUERY")[0]


def ensure_chunk_embeddings(db: Session, topic_id: int) -> int:
    """Embed any chunks of this topic that don't have vectors yet.
    Returns how many were embedded."""
    chunks = db.scalars(
        select(DocumentChunk)
        .join(Document)
        .where(Document.topic_id == topic_id, DocumentChunk.embedding.is_(None))
    ).all()
    if not chunks:
        return 0
    vectors = embed_documents([c.content for c in chunks])
    for chunk, vector in zip(chunks, vectors):
        chunk.embedding = vector
    db.commit()
    return len(chunks)


def retrieve_chunks(db: Session, topic: Topic, k: int = RETRIEVAL_K) -> list[DocumentChunk]:
    """The 'R' in RAG: the k chunks most similar to the topic, via pgvector."""
    query_vector = embed_query(f"{topic.name}. {topic.description}".strip())
    return list(
        db.scalars(
            select(DocumentChunk)
            .join(Document)
            .where(Document.topic_id == topic.id, DocumentChunk.embedding.is_not(None))
            .order_by(DocumentChunk.embedding.cosine_distance(query_vector))
            .limit(k)
        ).all()
    )


# ---------- generation schemas (what the model must return) ----------


class GenFlashcard(BaseModel):
    front: str
    back: str
    source_chunk_ids: list[int]


class GenNote(BaseModel):
    title: str
    content_md: str
    source_chunk_ids: list[int]


class GenOption(BaseModel):
    option_text: str
    is_correct: bool


class GenQuestion(BaseModel):
    qtype: Literal["mcq", "true_false", "short_answer"]
    prompt: str
    options: list[GenOption] = Field(default_factory=list)
    answer_text: str | None = None
    explanation: str = ""
    source_chunk_ids: list[int]


class GenQuiz(BaseModel):
    title: str
    questions: list[GenQuestion]


# ---------- prompts ----------


def locator(chunk: DocumentChunk | Row) -> str:
    """Where a chunk came from, in the units its source actually uses: a page
    for files, a timestamp for video transcripts (whose page_number is a
    start-second). Without this the model is told a video passage is on
    "page 372" and dutifully cites pages that don't exist."""
    if chunk.source_type == "youtube":
        return f"timestamp {chunk.page_number // 60}:{chunk.page_number % 60:02d}"
    return f"page {chunk.page_number}"


def build_context(chunks: list[DocumentChunk]) -> str:
    return "\n\n".join(
        f"[chunk {c.id}] ({locator(c)})\n{c.content}" for c in chunks
    )


GROUNDING_RULES = """STRICT RULES:
- Use ONLY the study material below. Do not add facts from outside knowledge.
- Every item MUST list the ids of the chunks it is based on in source_chunk_ids,
  using the integer N from the [chunk N] labels.
- If the material does not support an item, do not invent one — produce fewer items instead.
"""


def flashcards_prompt(topic: Topic, context: str, count: int) -> str:
    return f"""You are creating study flashcards for the topic "{topic.name}".
{GROUNDING_RULES}
Create up to {count} flashcards covering the most important, testable ideas in the material.
Each card: a clear, specific question on the front; a concise, complete answer on the back.

STUDY MATERIAL:
{context}"""


def notes_prompt(topic: Topic, context: str, count: int) -> str:
    return f"""You are writing structured revision notes for the topic "{topic.name}".
{GROUNDING_RULES}
Write 1 well-organized note in Markdown (headings, bullet points, key definitions
bolded). Cover the material thoroughly but concisely — a student should be able to
revise the topic from this note alone.

STUDY MATERIAL:
{context}"""


DIFFICULTY_GUIDANCE = {
    "intro": "Difficulty: INTRODUCTORY — test definitions and basic recognition. "
    "Direct questions, obviously-wrong distractors.",
    "standard": "Difficulty: STANDARD — mix recall with understanding. "
    "Plausible distractors that test real comprehension.",
    "exam": "Difficulty: EXAM-LEVEL — application and analysis, not recall. Use "
    "scenarios ('what happens if…'), subtle distractors that are wrong for a "
    "specific reason, and questions combining multiple ideas from the material.",
}


def quiz_prompt(
    topic: Topic,
    context: str,
    count: int,
    missed_prompts: list[str] | None = None,
    difficulty: str = "standard",
) -> str:
    # Adaptive bias: if the student has recently answered questions wrong,
    # steer the new quiz toward those ideas (still grounded in the material).
    weakness_section = ""
    if missed_prompts:
        missed = "\n".join(f"- {p}" for p in missed_prompts)
        weakness_section = f"""
The student recently answered questions about these ideas INCORRECTLY.
Prioritize questions that re-test these ideas from new angles (do not repeat
the exact same questions):
{missed}
"""
    return f"""You are writing a quiz for the topic "{topic.name}".
{GROUNDING_RULES}
{DIFFICULTY_GUIDANCE.get(difficulty, DIFFICULTY_GUIDANCE["standard"])}
{weakness_section}
Create 1 quiz with up to {count} questions: a mix of multiple-choice (4 options,
exactly one correct), true/false (options "True" and "False", exactly one correct),
and short-answer (answer_text is a number or one to four words, so that a student who
knows it types the same). Every question gets a
1-2 sentence explanation of the correct answer, grounded in the material.

STUDY MATERIAL:
{context}"""


# ---------- generation + mechanical citation validation ----------


def generate_structured(prompt: str, schema: type) -> object:
    """Call Gemini with a required JSON schema and return parsed objects."""
    response = with_fallback(
        lambda client: client.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=schema,
                temperature=0.4,
            ),
        )
    )
    if response.parsed is None:
        raise ValueError("Model returned unparseable output")
    return response.parsed


# ---------- document chat ----------


class ChatReply(BaseModel):
    answer: str
    source_chunk_ids: list[int]


def answer_about_document(
    question: str,
    history: list[tuple[str, str]],  # (role, content), oldest first
    chunks: list[DocumentChunk],
) -> ChatReply:
    """Answer a question grounded strictly in the given chunks.

    Deliberately agnostic about how many sources the chunks came from — one
    document's chat passes chunks from that document alone, topic chat passes
    chunks pooled across every source in the topic. Same grounding, same
    citation contract, either way.
    """
    context = build_context(chunks)
    convo = "\n".join(f"{role.upper()}: {content}" for role, content in history[-8:])
    prompt = f"""You are a study assistant answering questions using the student's own
study material — one or more documents and video transcripts they added. Use
ONLY the excerpts below. If the answer is not in them, say so plainly — do not
invent anything. Keep answers concise and clear. Cite the chunk ids you used in
source_chunk_ids (integers from the [chunk N] labels).

STUDY MATERIAL:
{context}

{"CONVERSATION SO FAR:" + chr(10) + convo if convo else ""}

STUDENT'S QUESTION: {question}"""
    return generate_structured(prompt, ChatReply)  # type: ignore[return-value]


def valid_citations(source_chunk_ids: list[int], allowed_ids: set[int]) -> bool:
    """An item passes only if it cites at least one chunk and every cited
    chunk was actually in the retrieved context. This is the mechanical
    line of defense against hallucinated content."""
    return bool(source_chunk_ids) and set(source_chunk_ids) <= allowed_ids
