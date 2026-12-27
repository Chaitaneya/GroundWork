"""A restart in the middle of the work, and days that start at your midnight."""

from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.analytics import count_by_day
from app.db import get_db
from app.deps import get_current_user
from app.main import app
from app.models import Base, Document, DocumentChunk, GenerationJob, Subject, Topic, User
from app.routers import generate
from app.stuck import give_up_on_old


def ago(**time):
    return datetime.now(timezone.utc) - timedelta(**time)


def test_only_old_unfinished_work_is_called_failed():
    jobs = [
        GenerationJob(status="running", created_at=ago(minutes=6)),
        GenerationJob(status="running", created_at=ago(minutes=1)),
        GenerationJob(status="done", created_at=ago(days=9)),
        Document(status="processing", created_at=ago(minutes=6)),
        Document(status="processing", created_at=ago(hours=1)),
    ]
    saved = []
    give_up_on_old(SimpleNamespace(commit=lambda: saved.append(1)), jobs)
    assert [j.status for j in jobs] == ["failed", "running", "done", "processing", "failed"]
    assert jobs[0].error and jobs[4].error and saved == [1]


@pytest.fixture
def topic(monkeypatch):
    monkeypatch.setattr(generate, "run_generation_job", lambda *a: None)
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine, tables=[m.__table__ for m in (User, Subject, Topic, Document, DocumentChunk, GenerationJob)])
    with Session(engine, expire_on_commit=False) as db:
        user = User(email="sam@example.org", password_hash=None, display_name="Sam")
        topic = Topic(name="Cells", description="", subject=Subject(name="Biology", description="", owner=user))
        db.add(topic)
        db.commit()
        app.dependency_overrides[get_db] = lambda: db
        app.dependency_overrides[get_current_user] = lambda: user
        yield TestClient(app), db, topic.id
    app.dependency_overrides.clear()


def test_a_topic_is_not_locked_by_work_that_died(topic):
    client, db, topic_id = topic
    make = lambda: client.post(f"/api/topics/{topic_id}/generate", json={"kind": "flashcards"})
    first = make()
    assert first.status_code == 202
    assert make().status_code == 409  # it may still be going

    db.get(GenerationJob, first.json()["id"]).created_at = ago(minutes=6)
    db.commit()
    assert make().status_code == 202


def test_a_late_review_counts_for_today_in_india():
    india = timezone(timedelta(hours=5, minutes=30))
    now = datetime(2026, 12, 27, 3, 30, tzinfo=india)  # still the 26th in UTC
    reviews = [datetime(2026, 12, 26, 21, 0, tzinfo=timezone.utc), datetime(2026, 12, 26, 12, 0, tzinfo=timezone.utc)]
    week = count_by_day(reviews, now)
    assert [day for day, _ in week] == [date(2026, 12, d) for d in range(21, 28)]
    assert week[-2:] == [(date(2026, 12, 26), 1), (date(2026, 12, 27), 1)]


def test_the_ai_waits_for_a_file_you_just_added(topic, monkeypatch):
    from app import ai, generation

    client, db, topic_id = topic
    document = Document(topic_id=topic_id, title="Cells", original_filename="cells.txt", status="processing", created_at=ago(seconds=2))
    job = GenerationJob(topic_id=topic_id, kind="notes")
    db.add_all([document, job])
    db.commit()

    def a_second_later(_):
        document.status = "ready"
        db.add(DocumentChunk(document_id=document.id, chunk_index=0, page_number=1, content="Cells divide."))
        db.commit()

    monkeypatch.setattr(generation, "SessionLocal", lambda bind: Session(db.get_bind(), expire_on_commit=False))
    monkeypatch.setattr(generation, "get_engine", lambda: None)
    monkeypatch.setattr(generation.time, "sleep", a_second_later)
    monkeypatch.setattr(ai, "ensure_chunk_embeddings", lambda *a: 0)
    monkeypatch.setattr(ai, "retrieve_chunks", lambda s, t: s.query(DocumentChunk).all())
    monkeypatch.setattr(ai, "generate_structured", lambda *a, **k: [])
    generation.run_generation_job(job.id)
    db.refresh(job)
    assert (job.status, job.error) == ("done", None)


def test_an_empty_topic_says_so(topic):
    from app.stuck import nothing_to_read

    _, db, topic_id = topic
    assert "Add a file first" in nothing_to_read(db, topic_id)
    db.add(Document(topic_id=topic_id, title="Cells", original_filename="cells.txt", status="processing", created_at=ago(seconds=2)))
    db.commit()
    assert "still reading" in nothing_to_read(db, topic_id)
