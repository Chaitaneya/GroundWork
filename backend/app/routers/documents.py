import logging
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response, UploadFile, status
from sqlalchemy import func, select

from .. import ai
from ..config import settings
from ..db import SessionLocal, get_engine
from ..deps import CurrentUser, DbSession
from ..ingestion import ExtractionError, ingest_file, ingest_youtube, youtube_id, youtube_title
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
from ..stuck import give_up_on_old
from .topics import get_owned_topic

router = APIRouter(prefix="/api", tags=["documents"])
logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB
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
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    return document


def process_document(document_id: int, filename: str, data: bytes) -> None:
    """Runs in the background AFTER the upload response is sent.

    Background tasks outlive the request, so they can't reuse the request's
    DB session — this opens its own. Whatever happens, the document ends up
    'ready' or 'failed', never stuck in 'processing'.
    """
    with SessionLocal(bind=get_engine()) as db:
        document = db.get(Document, document_id)
        if document is None:  # deleted while we were queued
            return
        try:
            page_count, chunks = ingest_file(filename, data)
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
        except ExtractionError as exc:
            document.status = "failed"
            document.error = str(exc)[:500]
        except Exception as exc:  # unexpected bug — still don't strand the doc
            document.status = "failed"
            logger.exception("Processing document %s failed", document_id)
            document.error = "Something went wrong while we read this. Delete it and try again."
        db.commit()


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
        except ExtractionError as exc:
            document.status = "failed"
            document.error = str(exc)[:500]
        except Exception as exc:  # unexpected bug — still don't strand the doc
            document.status = "failed"
            logger.exception("Processing document %s failed", document_id)
            document.error = "Something went wrong while we read this. Delete it and try again."
        db.commit()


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
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
):
    get_owned_topic(db, user.id, topic_id)
    filename = file.filename or "upload"
    if not filename.lower().endswith(ALLOWED_EXTENSIONS):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Only .pdf, .txt, and .md files are supported"
        )

    data = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File is larger than 25 MB"
        )
    if not data:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "File is empty")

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
        title=filename.rsplit(".", 1)[0][:255],
        original_filename=filename[:255],
        status="processing",
        file_data=data,  # kept for the in-app viewer
        source_type="pdf" if filename.lower().endswith(".pdf") else "text",
    )
    db.add(document)
    db.commit()

    # Respond now; parse/chunk after the response goes out. The client
    # watches document.status to know when it's done.
    background_tasks.add_task(process_document, document.id, filename, data)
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
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Document is not processed yet")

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
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "No indexed text in this document")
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
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST, "No indexed text in this topic yet"
            )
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
