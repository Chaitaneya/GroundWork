import logging
from concurrent.futures import ThreadPoolExecutor
from os.path import splitext
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import ai
from ..config import settings
from ..db import SessionLocal, get_engine
from ..deps import CurrentUser, DbSession
from ..guard import MAX_UPLOAD_BYTES, clean_text
from ..ingestion import ExtractionError, ingest_file, ingest_youtube, read_text, youtube_id, youtube_title
from ..models import Document, DocumentChunk, Subject, Topic
from ..ratelimit import limiter
from ..schemas import (
    ChatRequest,
    ChatResponse,
    ChatSource,
    ChunkOut,
    DocumentOut,
    YouTubeRequest,
)
from ..stuck import READING, give_up_on_old, nothing_to_read, started_after
from .topics import get_owned_topic

router = APIRouter(prefix="/api", tags=["documents"])
logger = logging.getLogger(__name__)

# One file at a time, away from the threads that answer visitors. The line holds
# only numbers: the files wait in the database, not in memory.
READER = ThreadPoolExecutor(max_workers=1, thread_name_prefix="reader")
MAX_WAITING = 20  # per account, so nobody can fill the line

ALLOWED_EXTENSIONS = (".pdf", ".txt", ".md")


def get_owned_document(db: DbSession, user_id: int, document_id: int) -> Document:
    # Ownership is three tables up: document → topic → subject → user.
    document = db.scalar(
        select(Document)
        .join(Topic)
        .join(Subject)
        .where(Document.id == document_id, Subject.user_id == user_id)
    )
    if document is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This file is gone, or it belongs to another account.")
    return document


def _fail(db: Session, document_id: int, why: str) -> None:
    db.rollback()  # it may have broken halfway, and half a file must not stay
    document = db.get(Document, document_id)
    if document is not None:
        document.status, document.error = "failed", why[:500]
        db.commit()


def process_document(document_id: int) -> None:
    """Runs in the background AFTER the upload response is sent.

    It outlives the request, so it can't reuse the request's DB session — this
    opens its own. Whatever happens, the document ends up 'ready' or 'failed',
    never stuck in 'processing'.
    """
    with SessionLocal(bind=get_engine()) as db:
        document = db.get(Document, document_id)
        if document is None:  # deleted while we were queued
            return
        try:
            page_count, chunks = ingest_file(document.original_filename, document.file_data)
            document.page_count = page_count
            for chunk in chunks:
                db.add(
                    DocumentChunk(
                        document_id=document_id,
                        chunk_index=chunk.index,
                        page_number=chunk.page_number,
                        content=chunk.content,
                    )
                )
            document.status = "ready"
            document.error = None
            db.commit()
        except ExtractionError as exc:
            _fail(db, document_id, str(exc))
        except Exception:  # unexpected bug — still don't strand the doc
            logger.exception("Processing document %s failed", document_id)
            _fail(db, document_id, "Something went wrong while we read this. Delete it and try again.")


def process_youtube(document_id: int, url: str) -> None:
    """The video twin of process_document: fetch the transcript, chunk it, and
    land the document in 'ready' or 'failed' — never stuck in 'processing'.

    Chunks carry a start-second in page_number; the parent's source_type is
    what tells everything downstream to read it as a timestamp.
    """
    with SessionLocal(bind=get_engine()) as db:
        document = db.get(Document, document_id)
        if document is None:  # deleted while we were queued
            return
        try:
            video_id, chunks = ingest_youtube(url)
            for chunk in chunks:
                db.add(
                    DocumentChunk(
                        document_id=document_id,
                        chunk_index=chunk.index,
                        page_number=chunk.page_number,
                        content=chunk.content,
                    )
                )
            # A transcript has no pages; the segment count is the honest
            # equivalent and is what the UI already knows how to show.
            document.page_count = len(chunks)
            title = youtube_title(video_id)
            if title:
                document.title = title
            document.status = "ready"
            document.error = None
            db.commit()
        except ExtractionError as exc:
            _fail(db, document_id, str(exc))
        except Exception:  # unexpected bug — still don't strand the doc
            logger.exception("Processing document %s failed", document_id)
            _fail(db, document_id, "Something went wrong while we read this. Delete it and try again.")


@router.post(
    "/topics/{topic_id}/youtube",
    response_model=DocumentOut,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("30/hour")  # keyed by user, see ratelimit.py
def add_youtube(
    request: Request,
    topic_id: int,
    body: YouTubeRequest,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
):
    """Add a YouTube video as reading material for a topic."""
    get_owned_topic(db, user.id, topic_id)
    # Validate the URL before creating a row — a typo should be a 400, not a
    # document that shows up in the list only to fail a second later.
    try:
        video_id = youtube_id(body.url)
    except ExtractionError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))

    document = Document(
        topic_id=topic_id,
        title=f"YouTube: {video_id}",  # replaced with the real title once fetched
        original_filename=body.url[:255],
        status="processing",
        source_type="youtube",
        source_url=body.url[:500],
    )
    db.add(document)
    db.commit()

    # Same shape as upload: respond now, fetch the transcript after. The
    # client's existing status polling covers it.
    background_tasks.add_task(process_youtube, document.id, body.url)
    return document


@router.post(
    "/topics/{topic_id}/documents",
    response_model=DocumentOut,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("60/hour")  # keyed by user, see ratelimit.py
def upload_document(
    request: Request,
    topic_id: int,
    file: UploadFile,
    user: CurrentUser,
    db: DbSession,
):
    get_owned_topic(db, user.id, topic_id)
    # Some programs send the whole path. We only want the name.
    filename = clean_text(file.filename or "").replace("\\", "/").rsplit("/", 1)[-1] or "upload"
    stem, ending = splitext(filename)
    filename = stem[: 255 - len(ending)] + ending  # a cut at the end would lose the .pdf
    if not filename.lower().endswith(ALLOWED_EXTENSIONS):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "The library takes PDF, TXT and MD files."
        )

    data = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "This file is larger than 25 MB."
        )
    if not data:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This file is empty.")
    if not filename.lower().endswith(".pdf"):
        data = clean_text(read_text(data)).encode()  # so the page shows what the AI reads

    waiting = db.scalar(
        select(func.count(Document.id))
        .join(Topic)
        .join(Subject)
        .where(Subject.user_id == user.id, Document.status == "processing", Document.created_at > started_after(READING))
    )
    if waiting >= MAX_WAITING:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"We’re still reading {waiting} of your files. Add this one when they’re done.",
        )

    # Files live in the database, and one account shouldn't be able to fill it.
    used = db.scalar(
        select(func.coalesce(func.sum(func.length(Document.file_data)), 0))
        .join(Topic)
        .join(Subject)
        .where(Subject.user_id == user.id)
    )
    if used + len(data) > settings.account_storage_mb * 1024 * 1024:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"Your library holds {settings.account_storage_mb} MB of files, and this one doesn’t fit. "
            "Delete a file you’re done with, then try again.",
        )

    document = Document(
        topic_id=topic_id,
        title=splitext(filename)[0].strip() or filename,
        original_filename=filename,
        status="processing",
        file_data=data,  # kept for the in-app viewer
        source_type="pdf" if filename.lower().endswith(".pdf") else "text",
    )
    db.add(document)
    db.commit()

    # Respond now, read it when its turn comes. The client watches
    # document.status to know when it's done.
    READER.submit(process_document, document.id)
    return document


@router.get("/topics/{topic_id}/documents", response_model=list[DocumentOut])
def list_documents(topic_id: int, user: CurrentUser, db: DbSession):
    get_owned_topic(db, user.id, topic_id)
    rows = db.execute(
        select(Document, func.count(DocumentChunk.id))
        .outerjoin(DocumentChunk)
        .where(Document.topic_id == topic_id)
        .group_by(Document.id)
        .order_by(Document.created_at)
    ).all()
    give_up_on_old(db, [doc for doc, _ in rows])
    return [
        DocumentOut.model_validate(doc).model_copy(update={"chunk_count": count})
        for doc, count in rows
    ]


@router.get("/documents/{document_id}", response_model=DocumentOut)
def get_document(document_id: int, user: CurrentUser, db: DbSession):
    document = get_owned_document(db, user.id, document_id)
    count = db.scalar(
        select(func.count())
        .select_from(DocumentChunk)
        .where(DocumentChunk.document_id == document_id)
    )
    return DocumentOut.model_validate(document).model_copy(update={"chunk_count": count or 0})


@router.get("/documents/{document_id}/chunks", response_model=list[ChunkOut])
def list_chunks(document_id: int, user: CurrentUser, db: DbSession):
    get_owned_document(db, user.id, document_id)
    return db.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.document_id == document_id)
        .order_by(DocumentChunk.chunk_index)
    ).all()


@router.get("/documents/{document_id}/file")
def get_document_file(document_id: int, user: CurrentUser, db: DbSession):
    document = get_owned_document(db, user.id, document_id)
    if document.source_type == "youtube":
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "This is a YouTube video, so there’s no file to open.",
        )
    if document.file_data is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "We don’t have the original file. Upload it again to read it here.",
        )
    lower = document.original_filename.lower()
    media = "application/pdf" if lower.endswith(".pdf") else "text/plain; charset=utf-8"
    return Response(
        content=document.file_data,
        media_type=media,
        # The encoded form takes any name. A plain filename="..." crashed on
        # every name outside Latin-1, such as one in Hindi.
        headers={
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(document.original_filename, safe='')}",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/documents/{document_id}/chat", response_model=ChatResponse)
@limiter.limit("30/hour")  # keyed by user — see ratelimit.py
def chat_with_document(
    request: Request, document_id: int, body: ChatRequest, user: CurrentUser, db: DbSession
):
    """Grounded Q&A over one document: retrieve its most relevant chunks for
    the question, answer strictly from them, return the cited passages."""
    document = get_owned_document(db, user.id, document_id)
    if document.status != "ready":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "We’re still reading this file. Ask again in a moment.")

    try:
        ai.ensure_chunk_embeddings(db, document.topic_id)
        query_vector = ai.embed_query(body.question)
        chunks = list(
            db.scalars(
                select(DocumentChunk)
                .where(
                    DocumentChunk.document_id == document_id,
                    DocumentChunk.embedding.is_not(None),
                )
                .order_by(DocumentChunk.embedding.cosine_distance(query_vector))
                .limit(6)
            ).all()
        )
        if not chunks:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "We found no words in this file, so there’s nothing to ask about.")
        reply = ai.answer_about_document(
            body.question, [(t.role, t.content) for t in body.history], chunks
        )
    except ai.AIConfigError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))
    except ai.AIOverloadedError as exc:
        # Gemini being busy is not this app breaking, and "Something went
        # wrong" tells the user nothing about whether retrying is worth it.
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))

    by_id = {c.id: c for c in chunks}
    sources = [
        ChatSource(
            document_id=by_id[cid].document_id,
            page_number=by_id[cid].page_number,
            snippet=by_id[cid].content[:300],
            source_type=by_id[cid].source_type,
            source_url=by_id[cid].source_url,
        )
        for cid in dict.fromkeys(reply.source_chunk_ids)  # dedupe, keep order
        if cid in by_id
    ]
    return ChatResponse(answer=reply.answer, sources=sources)


@router.post("/topics/{topic_id}/chat", response_model=ChatResponse)
@limiter.limit("30/hour")  # keyed by user — see ratelimit.py
def chat_with_topic(request: Request, topic_id: int, body: ChatRequest, user: CurrentUser, db: DbSession):
    """Grounded Q&A across EVERY source in a topic — PDFs and video transcripts
    pooled together. Same shape as document chat, wider retrieval."""
    get_owned_topic(db, user.id, topic_id)

    try:
        ai.ensure_chunk_embeddings(db, topic_id)
        query_vector = ai.embed_query(body.question)
        chunks = list(
            db.scalars(
                select(DocumentChunk)
                .join(Document)
                .where(Document.topic_id == topic_id, DocumentChunk.embedding.is_not(None))
                .order_by(DocumentChunk.embedding.cosine_distance(query_vector))
                .limit(8)
            ).all()
        )
        if not chunks:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, nothing_to_read(db, topic_id))
        reply = ai.answer_about_document(
            body.question, [(t.role, t.content) for t in body.history], chunks
        )
    except ai.AIConfigError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))
    except ai.AIOverloadedError as exc:
        # Gemini being busy is not this app breaking, and "Something went
        # wrong" tells the user nothing about whether retrying is worth it.
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))

    by_id = {c.id: c for c in chunks}
    sources = [
        ChatSource(
            document_id=by_id[cid].document_id,
            page_number=by_id[cid].page_number,
            snippet=by_id[cid].content[:300],
            source_type=by_id[cid].source_type,
            source_url=by_id[cid].source_url,
        )
        for cid in dict.fromkeys(reply.source_chunk_ids)
        if cid in by_id
    ]
    return ChatResponse(answer=reply.answer, sources=sources)


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(document_id: int, user: CurrentUser, db: DbSession):
    document = get_owned_document(db, user.id, document_id)
    db.delete(document)  # chunks cascade
    db.commit()
