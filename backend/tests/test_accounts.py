"""Who gets into an account, who gets counted, and how much they can upload.

Runs on an in-memory SQLite database with the few tables it needs. No network,
no real database, no real Google.
"""

import io
from datetime import timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app.config import DEV_SECRET, Settings, check_secret, settings
from app.db import get_db
from app.main import app
from app.models import Base, Document, PasswordResetToken, Subject, Topic, User
from app.ratelimit import limiter
from app.routers import auth, documents

OWNER = "owner@gmail.com"


@pytest.fixture
def db(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine, tables=[m.__table__ for m in (User, PasswordResetToken, Subject, Topic, Document)])
    monkeypatch.setattr(settings, "database_url", "")
    monkeypatch.setattr(settings, "google_client_id", "client")
    monkeypatch.setattr(auth, "send_email", lambda *a: None)
    with Session(engine, expire_on_commit=False) as session:
        app.dependency_overrides[get_db] = lambda: session
        limiter.reset()
        yield session
    app.dependency_overrides.clear()
    limiter.reset()


@pytest.fixture
def client(db):
    return TestClient(app)


def register(client, email=OWNER, password="first password"):
    assert client.post("/api/auth/register", json={"email": email, "password": password, "display_name": "Sam"}).status_code == 201
    return login(client, email, password)


def login(client, email, password):
    reply = client.post("/api/auth/login", data={"username": email, "password": password})
    return {"Authorization": f"Bearer {reply.json()['access_token']}"} if reply.status_code == 200 else None


def google(client, monkeypatch, **claims):
    info = {"email": OWNER, "email_verified": True, "name": "Sam", **claims}
    monkeypatch.setattr("google.oauth2.id_token.verify_oauth2_token", lambda *a, **k: info)
    return client.post("/api/auth/google", json={"credential": "x"})


# ---------- Google and passwords ----------


def test_google_locks_out_whoever_registered_the_address_first(client, monkeypatch):
    intruder = register(client)  # someone signs up with an address that isn't theirs
    assert client.get("/api/auth/me", headers=intruder).status_code == 200

    reply = google(client, monkeypatch)
    assert reply.status_code == 200
    owner = {"Authorization": f"Bearer {reply.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=owner).json()["auth_provider"] == "google"
    assert client.get("/api/auth/me", headers=intruder).status_code == 401
    assert login(client, OWNER, "first password") is None


def test_google_cannot_take_an_account_it_has_no_say_over(client, monkeypatch):
    # A Google account built on an Outlook address says nothing about who owns
    # that mailbox today.
    mine = register(client, "sam@outlook.com")
    assert google(client, monkeypatch, email="sam@outlook.com").status_code == 409
    assert client.get("/api/auth/me", headers=mine).status_code == 200
    assert google(client, monkeypatch, email="sam@outlook.com", hd="outlook.com").status_code == 200


def test_google_must_have_verified_the_address(client, monkeypatch):
    for claim in (False, None, "true"):
        assert google(client, monkeypatch, email_verified=claim).status_code == 401


def test_coming_back_with_google_keeps_the_same_account(client, monkeypatch):
    first = google(client, monkeypatch, email="new@outlook.com")
    again = google(client, monkeypatch, email="new@outlook.com")
    ids = {client.get("/api/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"}).json()["id"] for r in (first, again)}
    assert len(ids) == 1


def test_after_google_you_can_add_a_password_and_use_both(client, monkeypatch):
    sent = []
    monkeypatch.setattr(auth, "send_email", lambda to, subject, html: sent.append(subject))
    register(client)
    owner = {"Authorization": f"Bearer {google(client, monkeypatch).json()['access_token']}"}
    assert client.get("/api/auth/me", headers=owner).json()["has_password"] is False

    reply = client.post("/api/auth/change-password", json={"new_password": "my own password"}, headers=owner)
    assert reply.status_code == 200
    assert "Your GroundWork account has a password now" in sent
    assert login(client, OWNER, "my own password")
    # The next Google sign-in must not take it away again.
    again = {"Authorization": f"Bearer {google(client, monkeypatch).json()['access_token']}"}
    assert client.get("/api/auth/me", headers=again).json()["has_password"] is True
    assert login(client, OWNER, "my own password")
    assert login(client, OWNER, "first password") is None


def test_a_password_is_never_replaced_without_the_old_one(client):
    mine = register(client)
    for body in ({"new_password": "stolen session"}, {"current_password": "", "new_password": "stolen session"}):
        assert client.post("/api/auth/change-password", json=body, headers=mine).status_code == 400
    assert login(client, OWNER, "first password")


def test_changing_the_password_signs_out_every_other_device(client):
    laptop = register(client)
    phone = login(client, OWNER, "first password")
    reply = client.post("/api/auth/change-password", headers=laptop, json={"current_password": "first password", "new_password": "second password"})
    assert reply.status_code == 200
    assert client.get("/api/auth/me", headers=phone).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {reply.json()['access_token']}"}).status_code == 200


def test_the_public_key_never_signs_real_logins(monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    for weak in ("", DEV_SECRET):
        with pytest.raises(RuntimeError):
            check_secret(Settings(secret_key=weak))
    check_secret(Settings(secret_key="a" * 64))
    monkeypatch.delenv("RENDER")
    check_secret(Settings(secret_key=DEV_SECRET))  # fine on a laptop


def test_one_mailbox_is_one_account_however_you_type_it(client, monkeypatch):
    register(client, "Sam@Gmail.com")
    assert login(client, "sam@gmail.com", "first password")
    assert login(client, "SAM@GMAIL.COM", "first password")
    again = client.post("/api/auth/register", json={"email": "sam@gmail.com", "password": "first password", "display_name": "S"})
    assert again.status_code == 409
    assert google(client, monkeypatch, email="sam@gmail.com").status_code == 200
    assert login(client, "Sam@Gmail.com", "first password") is None


def test_a_mistyped_password_does_not_sign_you_out(client):
    me = register(client)
    reply = client.post("/api/auth/change-password", headers=me, json={"current_password": "oops", "new_password": "second password"})
    assert reply.status_code == 400  # the app signs out on a 401


def test_a_reset_link_works_once_and_keeps_its_token_out_of_the_address(client, db, monkeypatch):
    sent = []
    monkeypatch.setattr(auth, "send_email", lambda to, subject, html: sent.append(html))
    me = register(client)
    assert client.post("/api/auth/forgot-password", json={"email": OWNER}).status_code == 204
    assert client.post("/api/auth/forgot-password", json={"email": "nobody@gmail.com"}).status_code == 204
    assert len(sent) == 1
    link = sent[0].split('href="')[1].split('"')[0]
    assert "?" not in link
    row = db.query(PasswordResetToken).one()
    row.expires_at = row.expires_at.replace(tzinfo=timezone.utc)  # SQLite forgets the time zone
    body = {"token": link.split("#token=")[1], "new_password": "second password"}
    assert client.post("/api/auth/reset-password", json=body).status_code == 204
    assert client.get("/api/auth/me", headers=me).status_code == 401
    assert login(client, OWNER, "second password")
    assert client.post("/api/auth/reset-password", json=body).status_code == 400


# ---------- counting visitors ----------


def attempts(headers_for, times=14):
    """Log in badly, the way a server on Render hears it: uvicorn trusts every proxy."""
    behind_proxy = TestClient(ProxyHeadersMiddleware(app, trusted_hosts="*"))
    return [
        behind_proxy.post("/api/auth/login", data={"username": OWNER, "password": "nope"}, headers=headers_for(i)).status_code
        for i in range(times)
    ]


def test_a_made_up_address_does_not_reset_the_login_limit(db, monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    codes = attempts(lambda i: {"X-Forwarded-For": f"10.0.0.{i}, 203.0.113.9", "CF-Connecting-IP": "203.0.113.9"})
    assert codes == [401] * 10 + [429] * 4


def test_real_visitors_have_limits_of_their_own(db, monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    assert set(attempts(lambda i: {"CF-Connecting-IP": f"203.0.113.{i}"})) == {401}


def test_one_ipv6_home_counts_as_one_visitor(db, monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    codes = attempts(lambda i: {"CF-Connecting-IP": f"2001:db8:1:2::{i + 1:x}"})
    assert codes[-1] == 429


def test_the_header_means_nothing_away_from_render(db, monkeypatch):
    monkeypatch.delenv("RENDER", raising=False)
    assert attempts(lambda i: {"CF-Connecting-IP": f"203.0.113.{i}"})[-1] == 429


def test_a_spare_account_does_not_buy_more_login_attempts(client, db, monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    spare = register(client, "spare@gmail.com")
    limiter.reset()
    codes = attempts(lambda i: {"CF-Connecting-IP": "203.0.113.9", **(spare if i % 2 else {})})
    assert codes == [401] * 10 + [429] * 4


def test_an_address_written_the_ipv6_way_is_still_one_visitor(db, monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    assert set(attempts(lambda i: {"CF-Connecting-IP": f"::ffff:203.0.113.{i}"})) == {401}
    limiter.reset()
    assert attempts(lambda i: {"CF-Connecting-IP": "::ffff:203.0.113.9" if i % 2 else "203.0.113.9"})[-1] == 429


def test_every_route_has_a_ceiling(client):
    me = register(client)
    codes = [client.get("/api/auth/me", headers=me).status_code for _ in range(202)]
    assert codes[:195] == [200] * 195
    assert codes[-1] == 429


# ---------- uploads ----------


@pytest.fixture
def topic(client, db, monkeypatch):
    headers = register(client)
    monkeypatch.setattr(documents, "process_document", lambda *a: None)
    subject = client.post("/api/subjects", headers=headers, json={"name": "Bread"}).json()
    topic = client.post(f"/api/subjects/{subject['id']}/topics", headers=headers, json={"name": "Yeast"}).json()
    return headers, topic["id"]


def upload(client, topic, name="notes.txt", size=600_000):
    headers, topic_id = topic
    return client.post(f"/api/topics/{topic_id}/documents", headers=headers, files={"file": (name, io.BytesIO(b"x" * size))})


def test_an_account_has_room_for_so_much(client, topic, monkeypatch):
    monkeypatch.setattr(settings, "account_storage_mb", 1)
    assert upload(client, topic).status_code == 201
    second = upload(client, topic)
    assert second.status_code == 413
    assert "1 MB" in second.json()["detail"]


def test_writing_the_address_differently_does_not_buy_more_uploads(client, topic, monkeypatch):
    monkeypatch.setattr(documents, "MAX_WAITING", 1000)
    headers, topic_id = topic
    codes = [upload(client, (headers, str(topic_id).zfill(1 + i % 20)), size=5).status_code for i in range(62)]
    assert codes == [201] * 60 + [429] * 2


def test_files_with_hindi_names_open(client, topic):
    made = upload(client, topic, name="रोटी के नोट्स.txt", size=5)
    reply = client.get(f"/api/documents/{made.json()['id']}/file", headers=topic[0])
    assert (reply.status_code, reply.content) == (200, b"xxxxx")


def test_other_people_cannot_open_your_file(client, topic):
    made = upload(client, topic)
    stranger = register(client, "stranger@gmail.com")
    assert client.get(f"/api/documents/{made.json()['id']}/file", headers=stranger).status_code == 404


def test_a_pdf_can_be_too_long(monkeypatch):
    from pypdf import PdfWriter

    from app import pdfreader

    monkeypatch.setattr(pdfreader, "MAX_PAGES", 2)
    writer = PdfWriter()
    for _ in range(3):
        writer.add_blank_page(72, 72)
    out = io.BytesIO()
    writer.write(out)
    with pytest.raises(pdfreader.Unreadable, match="3 pages"):
        pdfreader.read(out.getvalue())
