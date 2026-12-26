"""Per-topic weakness analytics, computed in SQL at read time.

Nothing here is stored — no denormalized stats to keep in sync. The raw
signals live in `reviews` (append-only), `flashcards` (current SM-2 state),
and `attempt_answers`; this module turns them into one explainable score:

    weakness = 0.5·(1 − recent quiz accuracy)
             + 0.3·(again rate: how often cards are failed)
             + 0.2·(1 − normalized ease: how hard cards have become)

Missing signals (e.g. a topic with no quiz attempts yet) don't count as
zero — their weight is redistributed over the signals that exist.
"""

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import and_, case, func, select

from .concurrency import run_parallel
from .db import SessionLocal, get_engine
from .models import (
    AttemptAnswer,
    Flashcard,
    Quiz,
    QuizAttempt,
    Review,
    Subject,
    Topic,
)

RECENT_ATTEMPTS_PER_TOPIC = 10

WEIGHT_QUIZ = 0.5
WEIGHT_AGAIN = 0.3
WEIGHT_EASE = 0.2
EASE_MIN, EASE_MAX = 1.3, 2.5  # SM-2's floor and starting ease


@dataclass
class TopicStat:
    topic_id: int
    topic_name: str
    subject_name: str
    card_count: int
    due_count: int
    review_count: int
    again_rate: float | None      # share of reviews rated "Again"
    avg_ease: float | None
    quiz_attempt_count: int
    quiz_accuracy: float | None   # over the last N attempts
    weakness: float | None        # 0-100, None = no data yet


def _topic_rows(user_id: int):
    with SessionLocal(bind=get_engine()) as db:
        return db.execute(
            select(Topic.id, Topic.name, Subject.name)
            .join(Subject)
            .where(Subject.user_id == user_id)
            .order_by(Subject.name, Topic.position)
        ).all()


def _card_rows(user_id: int):
    # flashcard state per topic (accepted cards only)
    with SessionLocal(bind=get_engine()) as db:
        return db.execute(
            select(
                Flashcard.topic_id,
                func.count(Flashcard.id),
                func.avg(Flashcard.ease_factor),
                func.count(
                    case(
                        (
                            and_(
                                Flashcard.due_at <= func.now(),
                                Flashcard.suspended.is_(False),
                            ),
                            1,
                        )
                    )
                ),
            )
            .join(Topic)
            .join(Subject)
            .where(Subject.user_id == user_id, Flashcard.pending.is_(False))
            .group_by(Flashcard.topic_id)
        ).all()


def _review_rows(user_id: int):
    # review history per topic, from the append-only log
    with SessionLocal(bind=get_engine()) as db:
        return db.execute(
            select(
                Flashcard.topic_id,
                func.count(Review.id),
                func.sum(case((Review.rating == 1, 1), else_=0)),
            )
            .join(Flashcard, Review.flashcard_id == Flashcard.id)
            .join(Topic)
            .join(Subject)
            .where(Subject.user_id == user_id)
            .group_by(Flashcard.topic_id)
        ).all()


def _quiz_rows(user_id: int):
    # recent quiz accuracy per topic — window function ranks each topic's
    # attempts newest-first, keeps the last N, then aggregates their answers.
    with SessionLocal(bind=get_engine()) as db:
        recent = (
            select(
                QuizAttempt.id.label("attempt_id"),
                Quiz.topic_id.label("topic_id"),
                func.row_number()
                .over(partition_by=Quiz.topic_id, order_by=QuizAttempt.started_at.desc())
                .label("rn"),
            )
            .join(Quiz, QuizAttempt.quiz_id == Quiz.id)
            .join(Topic)
            .join(Subject)
            .where(Subject.user_id == user_id, QuizAttempt.completed_at.is_not(None))
        ).subquery()
        return db.execute(
            select(
                recent.c.topic_id,
                func.count(func.distinct(recent.c.attempt_id)),
                func.count(AttemptAnswer.id),
                func.sum(case((AttemptAnswer.is_correct, 1), else_=0)),
            )
            .join(AttemptAnswer, AttemptAnswer.attempt_id == recent.c.attempt_id)
            .where(recent.c.rn <= RECENT_ATTEMPTS_PER_TOPIC)
            .group_by(recent.c.topic_id)
        ).all()


def topic_stats(user_id: int) -> list[TopicStat]:
    # Four independent SELECTs, none depending on another's result — run
    # them concurrently instead of paying Neon's round-trip latency 4 times.
    topic_rows, card_rows, review_rows, quiz_rows = run_parallel(
        lambda: _topic_rows(user_id),
        lambda: _card_rows(user_id),
        lambda: _review_rows(user_id),
        lambda: _quiz_rows(user_id),
    )
    topics = topic_rows
    cards = {r[0]: r for r in card_rows}
    reviews = {r[0]: r for r in review_rows}
    quizzes = {r[0]: r for r in quiz_rows}

    stats: list[TopicStat] = []
    for topic_id, topic_name, subject_name in topics:
        _, card_count, avg_ease, due_count = cards.get(topic_id, (topic_id, 0, None, 0))
        _, review_count, again_count = reviews.get(topic_id, (topic_id, 0, 0))
        _, attempt_count, answer_count, correct_count = quizzes.get(
            topic_id, (topic_id, 0, 0, 0)
        )

        again_rate = (again_count or 0) / review_count if review_count else None
        quiz_accuracy = (correct_count or 0) / answer_count if answer_count else None

        # Weighted score over whichever signals exist.
        components: list[tuple[float, float]] = []
        if quiz_accuracy is not None:
            components.append((WEIGHT_QUIZ, 1 - quiz_accuracy))
        if again_rate is not None:
            components.append((WEIGHT_AGAIN, again_rate))
        if avg_ease is not None:
            normalized = (float(avg_ease) - EASE_MIN) / (EASE_MAX - EASE_MIN)
            components.append((WEIGHT_EASE, 1 - max(0.0, min(1.0, normalized))))
        weakness = (
            round(100 * sum(w * v for w, v in components) / sum(w for w, _ in components), 1)
            if components
            else None
        )

        stats.append(
            TopicStat(
                topic_id=topic_id,
                topic_name=topic_name,
                subject_name=subject_name,
                card_count=card_count,
                due_count=due_count,
                review_count=review_count,
                again_rate=round(again_rate, 3) if again_rate is not None else None,
                avg_ease=round(float(avg_ease), 2) if avg_ease is not None else None,
                quiz_attempt_count=attempt_count,
                quiz_accuracy=round(quiz_accuracy, 3) if quiz_accuracy is not None else None,
                weakness=weakness,
            )
        )
    return stats


def weakness_by_topic(user_id: int) -> dict[int, float]:
    """topic_id -> weakness, for ordering the review queue."""
    return {s.topic_id: s.weakness for s in topic_stats(user_id) if s.weakness is not None}


def last_days(now: datetime, days: int = 7) -> list[date]:
    return [now.date() - timedelta(days=i) for i in range(days - 1, -1, -1)]


def count_by_day(times: Iterable[datetime], now: datetime) -> list[tuple[date, int]]:
    """How many of `times` fall on each of the last seven days, where a day
    starts at midnight in the time zone of `now`."""
    counts = Counter(t.astimezone(now.tzinfo).date() for t in times)
    return [(day, counts[day]) for day in last_days(now)]


def reviews_by_day(user_id: int, offset: int = 0) -> list[tuple[date, int]]:
    """Reviews on each of the last seven days. `offset` is how many minutes the
    visitor's clock is ahead of UTC. In India a day would otherwise start at
    half past five in the morning, and a late review counted for yesterday."""
    now = datetime.now(timezone(timedelta(minutes=offset)))
    since = datetime.combine(last_days(now)[0], time.min, now.tzinfo)
    with SessionLocal(bind=get_engine()) as db:
        times = db.scalars(
            select(Review.reviewed_at)
            .join(Flashcard, Review.flashcard_id == Flashcard.id)
            .join(Topic)
            .join(Subject)
            .where(Subject.user_id == user_id, Review.reviewed_at >= since)
        ).all()
    return count_by_day(times, now)
