import csv
import io

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import get_db
from app.deps import get_current_user
from app.main import app
from app.models import Base, Document, DocumentChunk, Flashcard, FlashcardSource, Subject, Topic, User
from app.routers.topics import _anki_field, flashcards_to_anki_csv


def test_csv_shape_and_escaping():
    rows = [
        ("Plain front", "Plain back"),
        ("Has, a comma", 'Has a "quote"'),
        ("Has\na newline", "back"),
    ]
    csv_text = flashcards_to_anki_csv(rows)
    parsed = list(csv.reader(io.StringIO(csv_text)))
    assert parsed == [list(r) for r in rows]


def test_anki_gets_text_not_html():
    # Anki draws fields as HTML, so a card written from a hostile file could
    # make it load a stranger's image, and "a < b" would lose its end.
    assert _anki_field('<img src="https://evil.example">') == '&lt;img src="https://evil.example"&gt;'
    assert _anki_field("if a < b\nthen swap") == "if a &lt; b<br>then swap"


@pytest.fixture
def deck():
    """A topic with a card from a PDF, one from a video and one written by hand."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    tables = (User, Subject, Topic, Document, DocumentChunk, Flashcard, FlashcardSource)
    Base.metadata.create_all(engine, tables=[m.__table__ for m in tables])
    with Session(engine, expire_on_commit=False) as db:
        user = User(email="sam@example.org", password_hash=None, display_name="Sam")
        topic = Topic(name="Cells", description="", subject=Subject(name="Biology", description="", owner=user))
        pdf = Document(topic=topic, title="Cell <biology>", original_filename="cells.pdf", status="ready", source_type="pdf")
        video = Document(topic=topic, title="Cells in 5 minutes", original_filename="", status="ready", source_type="youtube")
        chunks = [
            DocumentChunk(document=pdf, chunk_index=0, page_number=9, content="later"),
            DocumentChunk(document=pdf, chunk_index=1, page_number=4, content="first"),
            DocumentChunk(document=video, chunk_index=0, page_number=125, content="spoken"),
        ]
        db.add_all([topic, *chunks])
        db.flush()
        cards = [Flashcard(topic_id=topic.id, front=front, back="A", origin="ai") for front in ("pdf", "video", "by hand")]
        db.add_all(cards)
        db.flush()
        for card, chunk in ((0, 0), (0, 1), (1, 2)):
            db.add(FlashcardSource(flashcard_id=cards[card].id, chunk_id=chunks[chunk].id))
        db.commit()
        app.dependency_overrides[get_db] = lambda: db
        app.dependency_overrides[get_current_user] = lambda: user
        yield TestClient(app), topic.id
    app.dependency_overrides.clear()


def test_the_list_says_where_each_card_came_from(deck):
    client, topic = deck
    cards = client.get(f"/api/topics/{topic}/flashcards").json()
    assert {c["front"]: c["source"] for c in cards} == {
        "pdf": "Cell <biology>, page 4",
        "video": "Cells in 5 minutes, timestamp 2:05",
        "by hand": None,
    }


def test_the_file_for_anki_says_it_too(deck):
    client, topic = deck
    rows = list(csv.reader(io.StringIO(client.get(f"/api/topics/{topic}/export/anki").text)))
    assert ["pdf", "A<br><br>Cell &lt;biology&gt;, page 4"] in rows
    assert ["by hand", "A"] in rows
