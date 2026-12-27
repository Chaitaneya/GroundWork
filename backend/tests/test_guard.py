"""What a stranger, a broken app or a curious student could send us.

Every route is tried, also the ones somebody adds later."""

import json
import re

import pytest
from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import ingestion, ratelimit, security
from app.config import settings
from app.db import get_db
from app.guard import clean_text
from app.main import app
from app.models import Base, Document
from app.ratelimit import limiter
from app.routers import auth, documents, generate

OPEN = {"/api/health", "/api/db-check", "/api/auth/register", "/api/auth/login", "/api/auth/google", "/api/auth/forgot-password", "/api/auth/reset-password"}


def routes(found=None):
    for route in app.routes if found is None else found:
        if hasattr(route, "original_router"):
            yield from routes(route.original_router.routes)
        elif getattr(route, "methods", None) and route.path.startswith("/api"):
            yield from ((m, route.path) for m in sorted(route.methods - {"HEAD", "OPTIONS"}))


ROUTES = sorted(set(routes()))


@pytest.fixture
def site(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    monkeypatch.setattr(settings, "database_url", "")
    monkeypatch.setattr(settings, "gemini_api_key", "")
    monkeypatch.setattr(settings, "gemini_api_key_fallback", "")
    # Slow on purpose in real life. Here it only has to work.
    monkeypatch.setattr(security, "_hasher", PasswordHash((Argon2Hasher(time_cost=1, memory_cost=8, parallelism=1),)))
    monkeypatch.setattr(limiter, "enabled", False)
    monkeypatch.setattr(ratelimit, "_EVERYTHING", ratelimit.parse("100000/minute"))
    monkeypatch.setattr(auth, "send_email", lambda *a: None)
    monkeypatch.setattr(documents.READER, "submit", lambda *a: None)
    monkeypatch.setattr(documents, "process_youtube", lambda *a: None)
    monkeypatch.setattr(generate, "run_generation_job", lambda *a: None)
    with Session(engine, expire_on_commit=False, autoflush=False) as db:
        app.dependency_overrides[get_db] = lambda: db
        limiter.reset()
        yield TestClient(app, raise_server_exceptions=False), db
    app.dependency_overrides.clear()
    limiter.reset()


def sign_up(client, name):
    who = {"email": f"{name}@example.org", "password": "long enough", "display_name": name}
    assert client.post("/api/auth/register", json=who).status_code == 201
    reply = client.post("/api/auth/login", data={"username": who["email"], "password": who["password"]})
    return {"Authorization": f"Bearer {reply.json()['access_token']}"}


@pytest.fixture
def owner(site):
    """Somebody with one of everything."""
    client, _ = site
    me = sign_up(client, "owner")

    def make(path, **body):
        reply = client.post(path, json=body, headers=me)
        assert reply.status_code < 300, reply.text
        return reply.json()["id"]

    subject = make("/api/subjects", name="Biology")
    topic = make(f"/api/subjects/{subject}/topics", name="Cells")
    quiz = make(f"/api/topics/{topic}/quizzes", title="Quiz")
    question = make(f"/api/quizzes/{quiz}/questions", qtype="short_answer", prompt="Why?", answer_text="Because")
    ids = {
        "subject_id": subject,
        "topic_id": topic,
        "quiz_id": quiz,
        "question_id": question,
        "attempt_id": make(f"/api/quizzes/{quiz}/attempts", answers=[{"question_id": question, "given_answer": "Dunno"}]),
        "note_id": make(f"/api/topics/{topic}/notes", title="Note", content_md="text"),
        "flashcard_id": make(f"/api/topics/{topic}/flashcards", front="Q", back="A"),
        "document_id": client.post(f"/api/topics/{topic}/documents", files={"file": ("a.txt", b"words")}, headers=me).json()["id"],
    }
    return me, ids


BODIES = {
    "/subjects": {"name": "X", "description": ""},
    "/subjects/{subject_id}": {"name": "X"},
    "/subjects/{subject_id}/topics": {"name": "X"},
    "/topics/{topic_id}": {"name": "X"},
    "/notes": {"title": "X", "content_md": "x"},
    "/notes/{note_id}": {"title": "X", "content_md": "x"},
    "/flashcards": {"front": "X", "back": "x"},
    "/flashcards/{flashcard_id}": {"front": "X", "back": "x"},
    "/review": {"rating": 3},
    "/quizzes": {"title": "X"},
    "/questions": {"qtype": "short_answer", "prompt": "X", "answer_text": "x"},
    "/attempts": {"answers": []},
    "/generate": {"kind": "notes"},
    "/chat": {"question": "x", "history": []},
    "/youtube": {"url": "https://youtu.be/dQw4w9WgXcQ"},
}


def body_for(path):
    return next((b for end, b in sorted(BODIES.items(), key=lambda x: -len(x[0])) if path.endswith(end)), {})


def call(client, method, path, headers, ids, body=None):
    url = re.sub(r"{(\w+)}", lambda m: str(ids[m[1]]), path)
    if path.endswith("/documents") and method == "POST":
        return client.post(url, files={"file": ("a.txt", b"words")}, headers=headers)
    if method in ("GET", "DELETE"):
        return client.request(method, url, headers=headers)
    raw = json.dumps(body_for(path) if body is None else body).encode()
    return client.request(method, url, content=raw, headers={**headers, "Content-Type": "application/json"})


@pytest.mark.parametrize(("method", "path"), [r for r in ROUTES if "{" in r[1]])
def test_a_stranger_finds_nothing(site, owner, method, path):
    client, _ = site
    stranger = sign_up(client, "stranger")
    assert call(client, method, path, stranger, owner[1]).status_code == 404


@pytest.mark.parametrize(("method", "path"), [r for r in ROUTES if r[1] not in OPEN])
def test_nothing_private_without_a_login(site, method, path):
    client, _ = site
    ids = dict.fromkeys(re.findall(r"{(\w+)}", path), 1)
    assert call(client, method, path, {}, ids).status_code == 401


@pytest.mark.parametrize(("method", "path"), [r for r in ROUTES if "{" in r[1]])
def test_an_id_that_cannot_exist(site, owner, method, path):
    client, _ = site
    for number in (0, 2**31, 10**30):
        assert call(client, method, path, owner[0], dict.fromkeys(owner[1], number)).status_code == 404


@pytest.mark.parametrize(("method", "path"), [r for r in ROUTES if r[0] in ("POST", "PATCH") and body_for(r[1])])
def test_broken_input_gets_an_answer(site, owner, method, path):
    client, db = site
    good = body_for(path)
    for field in good:
        for value in (None, "zero\x00byte", "half\ud800", 5, [], {}, "x" * 200_000):
            reply = call(client, method, path, owner[0], owner[1], {**good, field: value})
            assert reply.status_code != 500, (field, str(value)[:20], reply.text)
            if reply.status_code == 422:
                assert isinstance(reply.json()["detail"], str)
    for raw in (b"", b"{", b"null", b"[" * 100_000, b"\xff"):
        url = re.sub(r"{(\w+)}", lambda m: str(owner[1][m[1]]), path)
        assert client.request(method, url, content=raw, headers={**owner[0], "Content-Type": "application/json"}).status_code != 500


def test_the_form_says_what_to_change(site):
    client, _ = site
    good = {"email": "sam@example.org", "password": "long enough", "display_name": "Sam"}
    say = lambda **change: client.post("/api/auth/register", json={**good, **change}).json()["detail"]
    assert say(email="sam@example") == "That doesn’t look like an email address."
    assert say(password="short") == "The password needs 8 characters or more."
    assert say(display_name="") == "Fill in the name."
    assert say(display_name="x" * 101) == "The name can have up to 100 characters."


def test_a_name_you_already_have(site, owner):
    client, _ = site
    me, ids = owner
    other = client.post("/api/subjects", json={"name": "Physics"}, headers=me).json()["id"]
    assert client.patch(f"/api/subjects/{other}", json={"name": "Biology"}, headers=me).status_code == 409
    assert client.patch(f"/api/subjects/{other}", json={"name": "Physics", "description": "same name, new text"}, headers=me).status_code == 200
    client.post(f"/api/subjects/{ids['subject_id']}/topics", json={"name": "Leaves"}, headers=me)
    assert client.patch(f"/api/topics/{ids['topic_id']}", json={"name": "Leaves"}, headers=me).status_code == 409


def test_a_request_has_a_size(site, owner):
    client, _ = site
    me, ids = owner
    reply = client.post(f"/api/topics/{ids['topic_id']}/notes", content=b"x" * 3_000_000, headers={**me, "Origin": settings.cors_origins[0]})
    assert reply.status_code == 413
    assert reply.headers["access-control-allow-origin"] == settings.cors_origins[0]  # so the page can read why

    def without_a_length():
        for _ in range(40):
            yield b"x" * 100_000

    assert client.post(f"/api/topics/{ids['topic_id']}/notes", content=without_a_length(), headers=me).status_code == 413


def test_private_answers_stay_out_of_caches(site, owner):
    client, _ = site
    reply = client.get("/api/subjects", headers=owner[0])
    assert reply.headers["cache-control"] == "no-store"
    assert reply.headers["x-content-type-options"] == "nosniff"


def test_sign_in_takes_as_long_for_an_unknown_address(site, monkeypatch):
    client, _ = site
    sign_up(client, "owner")
    checked = []
    real = auth.verify_password
    monkeypatch.setattr(auth, "verify_password", lambda *a: checked.append(1) or real(*a))
    for address in ("owner@example.org", "nobody@example.org"):
        assert client.post("/api/auth/login", data={"username": address, "password": "wrong"}).status_code == 401
    assert len(checked) == 2


def test_nobody_fills_your_inbox(site, monkeypatch):
    client, _ = site
    sign_up(client, "owner")
    sent = []
    monkeypatch.setattr(auth, "send_email", lambda to, *a: sent.append(to))
    for _ in range(9):  # from as many networks as you like
        assert client.post("/api/auth/forgot-password", json={"email": "owner@example.org"}).status_code == 204
    assert len(sent) == 5


# ---------- files ----------

WORDS = "Plants make sugar from light, water and carbon dioxide. Café, naïve, 30 €. " * 20


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig", "utf-16", "cp1252"])
def test_text_files_from_windows(encoding):
    _, chunks = ingestion.ingest_file("notes.txt", WORDS.encode(encoding))
    assert chunks[0].content.startswith("Plants make sugar")
    assert "Café, naïve, 30 €." in chunks[0].content


def test_a_zero_byte_does_not_stop_a_file():
    _, chunks = ingestion.ingest_file("notes.txt", b"some words \x00 and more " * 40)
    assert "\x00" not in chunks[0].content
    assert clean_text("a\x00b\ud800c") == "abc"


@pytest.mark.parametrize(("sent", "title"), [("../../etc/passwd.txt", "passwd"), ("C:\\Users\\Sam\\notes.txt", "notes"), (".txt", ".txt"), ("प्रकाश.md", "प्रकाश")])
def test_a_file_gets_a_name_you_can_read(site, owner, sent, title):
    client, db = site
    me, ids = owner
    reply = client.post(f"/api/topics/{ids['topic_id']}/documents", files={"file": (sent, b"words")}, headers=me)
    assert reply.json()["title"] == title


def test_a_file_that_breaks_the_database_ends_as_failed(site, owner, monkeypatch):
    client, db = site
    monkeypatch.undo()
    document = db.get(Document, owner[1]["document_id"])
    monkeypatch.setattr(documents, "SessionLocal", lambda bind: Session(db.get_bind(), expire_on_commit=False, autoflush=False))
    monkeypatch.setattr(documents, "get_engine", lambda: None)
    monkeypatch.setattr(documents, "ingest_file", lambda *a: (1, [ingestion.PreparedChunk(0, 1, None)]))  # not allowed to be empty
    documents.process_document(document.id)
    db.refresh(document)
    assert document.status == "failed"
    assert document.error.startswith("Something went wrong")


def test_a_very_long_name_keeps_its_ending(site, owner):
    client, db = site
    me, ids = owner
    reply = client.post(f"/api/topics/{ids['topic_id']}/documents", files={"file": ("x" * 400 + ".md", b"words")}, headers=me)
    name = db.get(Document, reply.json()["id"]).original_filename
    assert len(name) == 255 and name.endswith("x.md")


def test_one_account_cannot_fill_the_line(site, owner, monkeypatch):
    client, _ = site
    monkeypatch.setattr(documents, "MAX_WAITING", 10)
    me, ids = owner  # one file is waiting already
    upload = lambda who, topic: client.post(f"/api/topics/{topic}/documents", files={"file": ("a.txt", b"words")}, headers=who).status_code
    assert [upload(me, ids["topic_id"]) for _ in range(11)] == [201] * 9 + [429] * 2

    other = sign_up(client, "other")
    subject = client.post("/api/subjects", json={"name": "S"}, headers=other).json()["id"]
    topic = client.post(f"/api/subjects/{subject}/topics", json={"name": "T"}, headers=other).json()["id"]
    assert upload(other, topic) == 201
