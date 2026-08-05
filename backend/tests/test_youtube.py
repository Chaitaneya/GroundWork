"""YouTube source handling: URL parsing and the page-vs-timestamp split.

Both are pure logic — no network, no database — so they test cleanly. The
transcript fetch itself isn't tested here; it depends on a live video.
"""

import pytest

from app.ai import locator
from app.ingestion import ExtractionError, youtube_id
from app.models import Document, DocumentChunk

VIDEO_ID = "aircAruvnKk"


@pytest.mark.parametrize(
    "url",
    [
        "https://www.youtube.com/watch?v=aircAruvnKk",
        "https://youtube.com/watch?v=aircAruvnKk&list=PLabc",
        "https://youtu.be/aircAruvnKk",
        "https://youtu.be/aircAruvnKk?si=sharetoken",
        "https://www.youtube.com/embed/aircAruvnKk",
        "https://www.youtube.com/shorts/aircAruvnKk",
        "  aircAruvnKk  ",  # bare id, pasted with stray whitespace
    ],
)
def test_youtube_id_accepts_every_common_url_form(url: str):
    assert youtube_id(url) == VIDEO_ID


@pytest.mark.parametrize(
    "url",
    ["https://vimeo.com/12345678", "not a url at all", "https://youtube.com/watch?v=tooshort"],
)
def test_youtube_id_rejects_non_youtube_links(url: str):
    # A user-facing message, not a stack trace — the route turns this into a 400.
    with pytest.raises(ExtractionError):
        youtube_id(url)


def _chunk(source_type: str, page_number: int) -> DocumentChunk:
    chunk = DocumentChunk(page_number=page_number, content="…")
    chunk.document = Document(source_type=source_type)
    return chunk


def test_locator_reads_video_page_numbers_as_timestamps():
    # page_number is a start-second on video sources; without this the model
    # would be told a transcript passage lives on "page 372".
    assert locator(_chunk("youtube", 372)) == "timestamp 6:12"
    assert locator(_chunk("youtube", 5)) == "timestamp 0:05"
    assert locator(_chunk("youtube", 0)) == "timestamp 0:00"


def test_locator_still_reads_files_as_pages():
    assert locator(_chunk("pdf", 12)) == "page 12"
    assert locator(_chunk("text", 1)) == "page 1"


def test_chunk_mirrors_its_document_source_fields():
    chunk = DocumentChunk(page_number=90, content="…")
    chunk.document = Document(source_type="youtube", source_url="https://youtu.be/x")
    assert (chunk.source_type, chunk.source_url) == ("youtube", "https://youtu.be/x")
