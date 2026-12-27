"""PDFs that were made to hurt, and the reader that takes the blow."""

import os
import time
import zlib
from pathlib import Path

import pytest

from app import ingestion, pdfreader

SAMPLE = Path(__file__).parents[2] / "frontend/public/sample.pdf"


def pdf(content: bytes, pages: int = 1) -> bytes:
    """One page with this content, shown as often as you like."""
    packed = zlib.compress(content, 9)
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [%s] /Count %d >>" % (b"3 0 R " * pages, pages),
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d /Filter /FlateDecode >>\nstream\n%s\nendstream" % (len(packed), packed),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, places = b"%PDF-1.7\n", []
    for number, body in enumerate(objects, 1):
        places.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    table = b"".join(b"%010d 00000 n \n" % place for place in places)
    return out + b"xref\n0 6\n0000000000 65535 f \n%strailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (table, len(out))


LINE = b"BT /F1 12 Tf 50 700 Td (" + b"word " * 30 + b") Tj ET\n"


@pytest.mark.skipif(not SAMPLE.exists(), reason="only in the full repository")
def test_reads_an_honest_file():
    pages = ingestion.extract_pdf_pages(SAMPLE.read_bytes())
    assert [number for number, _ in pages] == [1, 2, 3, 4]
    assert "How bread rises" in pages[0][1]


def test_a_file_that_never_ends_only_stops_its_reader():
    small = pdf(LINE * 5_000, pages=2_000)  # hours of work in 20 KB
    assert len(small) < 50_000
    started = time.monotonic()
    with pytest.raises(pdfreader.Unreadable, match="takes too long"):
        pdfreader.read_apart(small, seconds=1)
    assert time.monotonic() - started < 10


def test_one_broken_page_does_not_cost_you_the_book(monkeypatch):
    from pypdf import PageObject

    real, calls = PageObject.extract_text, []

    def breaks_once(self, *args, **kwargs):
        calls.append(1)
        if len(calls) == 2:
            raise ValueError("broken")
        return real(self, *args, **kwargs)

    monkeypatch.setattr(PageObject, "extract_text", breaks_once)
    texts = pdfreader.read(pdf(LINE, pages=3))
    assert texts[0].startswith("word") and texts[1] == "" and texts[2].startswith("word")


@pytest.mark.parametrize("data", [b"", b"just words", b"%PDF-1.7\n", pdf(LINE)[:200]])
def test_what_is_no_pdf_says_so(data):
    with pytest.raises(pdfreader.Unreadable, match="didn’t open as a PDF"):
        pdfreader.read_apart(data)


def test_the_reader_gets_no_secrets(monkeypatch):
    seen = {}
    monkeypatch.setenv("SECRET_KEY", "do not pass on")
    real = pdfreader.subprocess.run
    monkeypatch.setattr(pdfreader.subprocess, "run", lambda *a, **k: seen.update(k) or real(*a, **k))
    pdfreader.read_apart(pdf(LINE))
    assert seen["env"] == {} and os.environ["SECRET_KEY"]
