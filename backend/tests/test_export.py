import csv
import io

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
