from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, status
from sqlalchemy import select

from ..deps import CurrentUser, DbSession
from ..generation import run_generation_job
from ..models import DocumentChunk, FlashcardSource, GenerationJob, NoteSource, QuestionSource
from ..ratelimit import limiter
from ..schemas import ChunkOut, GenerateRequest, GenerationJobOut
from ..stuck import WRITING, give_up_on_old, started_after
from .flashcards import get_owned_flashcard
from .notes import get_owned_note
from .topics import get_owned_topic

router = APIRouter(prefix="/api", tags=["ai"])


@router.post(
    "/topics/{topic_id}/generate",
    response_model=GenerationJobOut,
    status_code=status.HTTP_202_ACCEPTED,
)
# Keyed by user (see ratelimit.py), not IP — this is what actually protects
# the Gemini quota (a shared, limited resource) from one account burning
# through it, regardless of which network they're on.
@limiter.limit("20/hour")
def start_generation(
    request: Request,
    topic_id: int,
    body: GenerateRequest,
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
):
    get_owned_topic(db, user.id, topic_id)
    running = db.scalar(
        select(GenerationJob).where(
            GenerationJob.topic_id == topic_id,
            GenerationJob.kind == body.kind,
            GenerationJob.status.in_(("queued", "running")),
            GenerationJob.created_at > started_after(WRITING),
        )
    )
    if running:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "The AI is still writing the last ones. Give it a minute."
        )
    job = GenerationJob(topic_id=topic_id, kind=body.kind)
    db.add(job)
    db.commit()
    background_tasks.add_task(run_generation_job, job.id, body.count, body.difficulty)
    return job


@router.get("/topics/{topic_id}/generation-jobs", response_model=list[GenerationJobOut])
def list_generation_jobs(topic_id: int, user: CurrentUser, db: DbSession):
    get_owned_topic(db, user.id, topic_id)
    jobs = db.scalars(
        select(GenerationJob)
        .where(GenerationJob.topic_id == topic_id)
        .order_by(GenerationJob.created_at.desc())
        .limit(10)
    ).all()
    give_up_on_old(db, jobs)
    return jobs


# ---------- source traceability ----------


@router.get("/flashcards/{flashcard_id}/sources", response_model=list[ChunkOut])
def flashcard_sources(flashcard_id: int, user: CurrentUser, db: DbSession):
    get_owned_flashcard(db, user.id, flashcard_id)
    return db.scalars(
        select(DocumentChunk)
        .join(FlashcardSource, FlashcardSource.chunk_id == DocumentChunk.id)
        .where(FlashcardSource.flashcard_id == flashcard_id)
        .order_by(DocumentChunk.page_number)
    ).all()


@router.get("/notes/{note_id}/sources", response_model=list[ChunkOut])
def note_sources(note_id: int, user: CurrentUser, db: DbSession):
    get_owned_note(db, user.id, note_id)
    return db.scalars(
        select(DocumentChunk)
        .join(NoteSource, NoteSource.chunk_id == DocumentChunk.id)
        .where(NoteSource.note_id == note_id)
        .order_by(DocumentChunk.page_number)
    ).all()


@router.get("/questions/{question_id}/sources", response_model=list[ChunkOut])
def question_sources(question_id: int, user: CurrentUser, db: DbSession):
    # ownership: question -> quiz -> topic -> subject
    from ..models import Question, Quiz, Subject, Topic

    owned = db.scalar(
        select(Question.id)
        .join(Quiz)
        .join(Topic)
        .join(Subject)
        .where(Question.id == question_id, Subject.user_id == user.id)
    )
    if owned is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This question is gone, or it belongs to another account.")
    return db.scalars(
        select(DocumentChunk)
        .join(QuestionSource, QuestionSource.chunk_id == DocumentChunk.id)
        .where(QuestionSource.question_id == question_id)
        .order_by(DocumentChunk.page_number)
    ).all()
