"""Marking typed answers, and counting one as right yourself."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import get_db
from app.deps import get_current_user
from app.main import app
from app.marking import same_answer
from app.models import AttemptAnswer, Base, Question, QuestionOption, Quiz, QuizAttempt, Subject, Topic, User


@pytest.mark.parametrize(
    ("given", "right"),
    [
        ("gliadin and glutenin", "Glutenin and gliadin"),
        ("Gliadin, glutenin", "Glutenin and gliadin"),
        ("salt & pepper", "Pepper and salt"),
        ("the mitochondria.", "Mitochondria"),
        ("60 degrees", "About 60 degrees"),
        ("30", "30%"),
        ("30 percent", "30%"),
        ("1,00,000", "100000"),
        ("O(N log N)", "O(n log n)"),
        ("bread   flour", "Bread flour"),
        ("प्रकाश संश्लेषण", "प्रकाश संश्लेषण।"),
        ("+", "+"),
    ],
)
def test_the_same_answer_in_other_clothes(given, right):
    assert same_answer(given, right)


@pytest.mark.parametrize(
    ("given", "right"),
    [
        ("", "Mitochondria"),
        ("  ", ""),
        ("...", "?!"),
        ("intramolecular", "intermolecular"),
        ("gas to liquid", "liquid to gas"),
        ("glutenin", "Glutenin and gliadin"),
        ("vitamin", "vitamin A"),
        ("4", "-4"),
        ("35", "3.5"),
        ("का", "की"),
    ],
)
def test_another_answer(given, right):
    assert not same_answer(given, right)


@pytest.fixture
def quiz():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    tables = (User, Subject, Topic, Quiz, Question, QuestionOption, QuizAttempt, AttemptAnswer)
    Base.metadata.create_all(engine, tables=[m.__table__ for m in tables])
    with Session(engine, expire_on_commit=False, autoflush=False) as db:
        me, other = (User(email=f"{n}@example.org", password_hash=None, display_name=n) for n in ("me", "other"))
        topic = Topic(name="Bread", description="", subject=Subject(name="Baking", description="", owner=me))
        db.add_all([topic, other])
        db.flush()
        quiz = Quiz(topic_id=topic.id, title="Bread", origin="ai")
        db.add(quiz)
        db.flush()
        typed = Question(quiz_id=quiz.id, qtype="short_answer", prompt="Weight?", answer_text="30% weightage, best one counts", explanation="", position=0)
        picked = Question(quiz_id=quiz.id, qtype="mcq", prompt="Steam?", explanation="", position=1)
        db.add_all([typed, picked])
        db.flush()
        db.add_all(QuestionOption(question_id=picked.id, option_text=t, is_correct=t == "Soft crust") for t in ("Soft crust", "Dry loaf"))
        db.commit()
        who = {"user": me}
        app.dependency_overrides[get_db] = lambda: db
        app.dependency_overrides[get_current_user] = lambda: who["user"]
        yield TestClient(app), quiz.id, typed.id, picked.id, lambda user=other: who.update(user=user)
    app.dependency_overrides.clear()


def test_you_can_count_a_typed_answer_as_right(quiz):
    client, quiz_id, typed, picked, become = quiz
    answers = [{"question_id": typed, "given_answer": "30 percent, only the best one"}, {"question_id": picked, "given_answer": "999"}]
    attempt = client.post(f"/api/quizzes/{quiz_id}/attempts", json={"answers": answers}).json()
    assert attempt["score_pct"] == 0
    assert {r["question_id"]: r["can_accept"] for r in attempt["results"]} == {typed: True, picked: False}

    accept = f"/api/attempts/{attempt['id']}/answers"
    assert client.post(f"{accept}/{picked}/accept").status_code == 404  # you can't wave through a wrong pick
    assert client.post(f"{accept}/{typed}/accept").json()["score_pct"] == 50
    assert client.get(f"/api/quizzes/{quiz_id}/attempts").json()[0]["score_pct"] == 50
    become()
    assert client.post(f"{accept}/{typed}/accept").status_code == 404


def test_no_answer_is_no_answer(quiz):
    client, quiz_id, typed, _, _ = quiz
    attempt = client.post(f"/api/quizzes/{quiz_id}/attempts", json={"answers": []}).json()
    assert not any(r["can_accept"] for r in attempt["results"])
    assert client.post(f"/api/attempts/{attempt['id']}/answers/{typed}/accept").status_code == 404
