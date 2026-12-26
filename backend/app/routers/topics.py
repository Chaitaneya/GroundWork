import csv
import html
import io
import re
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import contains_eager

from ..ai import locator
from ..deps import CurrentUser, DbSession
from ..models import Document, DocumentChunk, Flashcard, FlashcardSource, Subject, Topic
from ..schemas import TopicCreate, TopicOut, TopicUpdate
from .subjects import get_owned_subject

router = APIRouter(prefix="/api", tags=["topics"])


def get_owned_topic(db: DbSession, user_id: int, topic_id: int) -> Topic:
    # Ownership lives two tables up: topic → subject → user. The join
    # enforces it in one query.
    topic = db.scalar(
        select(Topic)
        .join(Subject)
        .where(Topic.id == topic_id, Subject.user_id == user_id)
    )
    if topic is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found")
    return topic


@router.get("/subjects/{subject_id}/topics", response_model=list[TopicOut])
def list_topics(subject_id: int, user: CurrentUser, db: DbSession):
    get_owned_subject(db, user.id, subject_id)
    return db.scalars(
        select(Topic).where(Topic.subject_id == subject_id).order_by(Topic.position)
    ).all()


@router.post(
    "/subjects/{subject_id}/topics",
    response_model=TopicOut,
    status_code=status.HTTP_201_CREATED,
)
def create_topic(subject_id: int, body: TopicCreate, user: CurrentUser, db: DbSession):
    get_owned_subject(db, user.id, subject_id)
    duplicate = db.scalar(
        select(Topic).where(Topic.subject_id == subject_id, Topic.name == body.name)
    )
    if duplicate:
        raise HTTPException(status.HTTP_409_CONFLICT, "This subject already has that topic")
    next_position = db.scalar(
        select(func.count()).select_from(Topic).where(Topic.subject_id == subject_id)
    )
    topic = Topic(
        subject_id=subject_id,
        name=body.name,
        description=body.description,
        position=next_position or 0,
    )
    db.add(topic)
    db.commit()
    return topic


@router.get("/topics/{topic_id}", response_model=TopicOut)
def get_topic(topic_id: int, user: CurrentUser, db: DbSession):
    return get_owned_topic(db, user.id, topic_id)


@router.patch("/topics/{topic_id}", response_model=TopicOut)
def update_topic(topic_id: int, body: TopicUpdate, user: CurrentUser, db: DbSession):
    topic = get_owned_topic(db, user.id, topic_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(topic, field, value)
    db.commit()
    return topic


@router.delete("/topics/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_topic(topic_id: int, user: CurrentUser, db: DbSession):
    topic = get_owned_topic(db, user.id, topic_id)
    db.delete(topic)
    db.commit()


# ---------- Anki export ----------


def flashcards_to_anki_csv(rows: list[tuple[str, str]]) -> str:
    """(front, back) pairs -> Anki-importable CSV text (no header row — Anki's
    modern CSV importer auto-detects column mapping). A pure function, no DB
    — directly testable."""
    buf = io.StringIO()
    csv.writer(buf).writerows(rows)
    return buf.getvalue()


def _anki_field(text: str) -> str:
    """Anki draws fields as HTML. Without escaping, "if a < b" loses its end,
    and a card written from a hostile file could make Anki load a stranger's
    image. Newlines become <br>, or they'd collapse."""
    return html.escape(text, quote=False).replace("\n", "<br>")


def _safe_ascii_filename(name: str) -> str:
    cleaned = re.sub(r"[^\x20-\x7E]", "_", name).replace('"', "").strip()
    return cleaned or "flashcards"


@router.get("/topics/{topic_id}/export/anki")
def export_anki(topic_id: int, user: CurrentUser, db: DbSession) -> Response:
    topic = get_owned_topic(db, user.id, topic_id)

    # Pending cards are AI proposals the user hasn't accepted yet — exporting
    # them would leak unreviewed content into someone's Anki deck. Suspended
    # cards are accepted and real, just paused from the review rotation, so
    # they stay in.
    cards = db.scalars(
        select(Flashcard)
        .where(Flashcard.topic_id == topic_id, Flashcard.pending.is_(False))
        .order_by(Flashcard.created_at)
    ).all()

    # First (lowest page/timestamp) source chunk per card, if any — eager
    # loads DocumentChunk.document via contains_eager so locator()'s
    # chunk.source_type property doesn't lazy-load per chunk (N+1).
    first_chunk_by_card: dict[int, DocumentChunk] = {}
    if cards:
        source_rows = db.execute(
            select(FlashcardSource.flashcard_id, DocumentChunk)
            .join(DocumentChunk, FlashcardSource.chunk_id == DocumentChunk.id)
            .join(Document, DocumentChunk.document_id == Document.id)
            .options(contains_eager(DocumentChunk.document))
            .where(FlashcardSource.flashcard_id.in_([c.id for c in cards]))
            .order_by(FlashcardSource.flashcard_id, DocumentChunk.page_number)
        ).all()
        for flashcard_id, chunk in source_rows:
            first_chunk_by_card.setdefault(flashcard_id, chunk)

    rows = []
    for card in cards:
        chunk = first_chunk_by_card.get(card.id)
        back = _anki_field(card.back)
        rows.append((_anki_field(card.front), f"{back}<br><br>{locator(chunk)}" if chunk else back))

    csv_text = flashcards_to_anki_csv(rows)
    ascii_name = _safe_ascii_filename(topic.name)
    encoded_name = quote(f"{topic.name}.csv")
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={
            "Content-Disposition": (
                f'attachment; filename="{ascii_name}.csv"; filename*=UTF-8\'\'{encoded_name}'
            )
        },
    )
