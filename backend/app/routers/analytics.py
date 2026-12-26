from fastapi import APIRouter, Query
from sqlalchemy import func, select

from ..analytics import reviews_by_day, topic_stats
from ..concurrency import run_parallel
from ..db import SessionLocal, get_engine
from ..deps import CurrentUser
from ..models import Flashcard, Quiz, QuizAttempt, Subject, Topic
from ..schemas import DashboardOut, DayCount, RecentAttempt, TopicStatOut

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


def _due_now(user_id: int) -> int:
    with SessionLocal(bind=get_engine()) as db:
        return db.scalar(
            select(func.count(Flashcard.id))
            .join(Topic)
            .join(Subject)
            .where(
                Subject.user_id == user_id,
                Flashcard.due_at <= func.now(),
                Flashcard.suspended.is_(False),
                Flashcard.pending.is_(False),
            )
        ) or 0


def _recent_attempts(user_id: int):
    with SessionLocal(bind=get_engine()) as db:
        return db.execute(
            select(
                QuizAttempt.id,
                Quiz.title,
                Topic.name,
                QuizAttempt.score_pct,
                QuizAttempt.started_at,
            )
            .join(Quiz, QuizAttempt.quiz_id == Quiz.id)
            .join(Topic)
            .join(Subject)
            .where(Subject.user_id == user_id, QuizAttempt.completed_at.is_not(None))
            .order_by(QuizAttempt.started_at.desc())
            .limit(10)
        ).all()


@router.get("/overview", response_model=DashboardOut)
def overview(user: CurrentUser, offset: int = Query(0, ge=-900, le=900)):
    # Four independent pieces of the dashboard, none needing another's
    # result — run them concurrently rather than serially (see concurrency.py).
    stats, due_now, recent_attempts, by_day = run_parallel(
        lambda: topic_stats(user.id),
        lambda: _due_now(user.id),
        lambda: _recent_attempts(user.id),
        lambda: reviews_by_day(user.id, offset),
    )

    return DashboardOut(
        topics=[TopicStatOut(**s.__dict__) for s in stats],
        due_now=due_now,
        reviews_by_day=[DayCount(day=d.isoformat(), count=c) for d, c in by_day],
        recent_attempts=[
            RecentAttempt(
                id=aid,
                quiz_title=title,
                topic_name=topic,
                score_pct=score,
                started_at=started,
            )
            for aid, title, topic, score, started in recent_attempts
        ],
    )
