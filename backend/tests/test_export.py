import csv
import io

from app.routers.topics import flashcards_to_anki_csv


def test_csv_shape_and_escaping():
    rows = [
        ("Plain front", "Plain back"),
        ("Has, a comma", 'Has a "quote"'),
        ("Has\na newline", "back"),
    ]
    csv_text = flashcards_to_anki_csv(rows)
    parsed = list(csv.reader(io.StringIO(csv_text)))
    assert parsed == [list(r) for r in rows]
