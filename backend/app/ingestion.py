"""PDF/text/YouTube → cleaned pages → chunks. See docs/pdf-pipeline.md for the why.

No database access anywhere in here, so the whole chunking pipeline is
unit-testable without infrastructure. The YouTube helpers are the only
functions that touch the network (to fetch a transcript and a title).
"""

import io
import json
import re
import urllib.parse
import urllib.request
from dataclasses import dataclass

from pypdf import PdfReader

from .config import settings

# All in "tokens", estimated as chars/4. These are starting values — tune
# them later by looking at real chunks.
TARGET_TOKENS = 650
OVERLAP_TOKENS = 100
MIN_CHUNK_TOKENS = 20

# A long textbook has about 1,500 pages.
MAX_PAGES = 2000

# A line must appear on at least this fraction of pages to count as a
# repeating header/footer.
REPEAT_LINE_THRESHOLD = 0.6


@dataclass
class PreparedChunk:
    index: int
    page_number: int  # page where the chunk starts
    content: str


class ExtractionError(Exception):
    """Raised when a file yields no usable text; message is user-facing."""


def _est_tokens(text: str) -> float:
    return len(text) / 4


# ---------- YouTube ----------

_YT_ID_RE = re.compile(
    r"(?:youtube\.com/(?:watch\?v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})"
)


def youtube_id(url: str) -> str:
    """Pull the 11-char video id out of any common YouTube URL form."""
    m = _YT_ID_RE.search(url.strip())
    if not m:
        # bare id pasted directly
        bare = url.strip()
        if re.fullmatch(r"[A-Za-z0-9_-]{11}", bare):
            return bare
        raise ExtractionError("That doesn’t look like a YouTube link.")
    return m.group(1)


def youtube_title(video_id: str) -> str | None:
    """The video's real title via YouTube's public oEmbed endpoint (no API key).

    Best-effort: a list of "YouTube: dQw4w9WgXcQ" rows is useless to study
    from, but a missing title is never worth failing an ingest over, so every
    error here returns None and the caller falls back to the id.
    """
    endpoint = "https://www.youtube.com/oembed?" + urllib.parse.urlencode(
        {"url": f"https://www.youtube.com/watch?v={video_id}", "format": "json"}
    )
    try:
        with urllib.request.urlopen(endpoint, timeout=5) as response:
            title = json.load(response).get("title")
    except Exception:
        return None
    return title.strip()[:200] if isinstance(title, str) and title.strip() else None


def _transcript_api() -> "YouTubeTranscriptApi":  # type: ignore[name-defined]
    """A plain fetch works from a laptop's residential IP (local dev), but
    YouTube outright blocks the same request from a cloud host's shared IP
    (Render, Heroku, AWS, ...) — an IpBlocked error, not a per-video problem.
    Routing through Webshare's rotating residential proxies is the fix the
    library's own maintainer documents for exactly this; empty credentials
    (the default, and every local dev setup) just fetch directly."""
    from youtube_transcript_api import YouTubeTranscriptApi
    from youtube_transcript_api.proxies import WebshareProxyConfig

    if not settings.webshare_proxy_username or not settings.webshare_proxy_password:
        return YouTubeTranscriptApi()
    return YouTubeTranscriptApi(
        proxy_config=WebshareProxyConfig(
            proxy_username=settings.webshare_proxy_username,
            proxy_password=settings.webshare_proxy_password,
        )
    )


def ingest_youtube(url: str) -> tuple[str, list["PreparedChunk"]]:
    """Fetch a video's transcript and chunk it. Each chunk's `page_number`
    holds the start-second of its first line, so the UI can cite a timestamp
    (and deep-link to that moment) exactly like a PDF page.

    Returns (video_id, chunks). Raises ExtractionError with a user-facing
    message when no usable transcript exists.
    """
    from youtube_transcript_api import RequestBlocked

    vid = youtube_id(url)
    try:
        fetched = _transcript_api().fetch(vid)
    except RequestBlocked as exc:
        # Not this video's fault — YouTube is rate-limiting/blocking this
        # server's IP outright (see _transcript_api's docstring). Telling the
        # user "captions may be disabled" here would be actively misleading.
        raise ExtractionError(
            "YouTube is blocking this server right now, so the video didn’t load. "
            "The video itself is fine. Upload a PDF or a text file instead."
        ) from exc
    except Exception as exc:
        raise ExtractionError(
            "We couldn’t get the words of this video. It may have no captions, or be blocked in some countries."
        ) from exc

    # Each transcript snippet becomes a (start_second, text) "page"; the shared
    # chunker accumulates them into ~650-token chunks tagged with the second
    # they begin at.
    segments: list[tuple[int, str]] = [
        (int(getattr(s, "start", 0)), (getattr(s, "text", "") or "").replace("\n", " ").strip())
        for s in fetched
    ]
    segments = [(sec, txt) for sec, txt in segments if txt]
    if not segments:
        raise ExtractionError("This video has no words in its captions.")

    chunks = chunk_pages(segments)
    if not chunks:
        raise ExtractionError("This video has too little speech to study from.")
    return vid, chunks


def extract_pdf_pages(data: bytes) -> list[tuple[int, str]]:
    """Return [(page_number, raw_text), ...] for a PDF file."""
    try:
        reader = PdfReader(io.BytesIO(data))
    except Exception as exc:
        raise ExtractionError("This file didn’t open as a PDF. It may be damaged, or have a password.") from exc

    try:
        count = len(reader.pages)
    except Exception as exc:  # pypdf only notices a password here
        raise ExtractionError("This file didn’t open as a PDF. It may be damaged, or have a password.") from exc
    if count > MAX_PAGES:
        raise ExtractionError(
            f"This PDF has {count:,} pages, and the library takes up to {MAX_PAGES:,}. "
            "Split it and upload the chapters you need."
        )

    pages = [(i + 1, page.extract_text() or "") for i, page in enumerate(reader.pages)]
    if not pages:
        raise ExtractionError("This PDF has no pages.")

    # Scanned PDFs are page images — no text layer to extract.
    total_chars = sum(len(text) for _, text in pages)
    if total_chars < 20 * len(pages):
        raise ExtractionError(
            "This PDF is a scan, so it has pictures of pages and no text to read. "
            "Scans aren’t supported yet."
        )
    return pages


def clean_pages(pages: list[tuple[int, str]]) -> list[tuple[int, str]]:
    """Normalize whitespace and strip repeating headers/footers.

    A line whose stripped form appears on most pages (e.g. a running book
    title) is furniture, not content. Pure page-number lines go too.
    """
    stripped_pages = [
        (no, [line.strip() for line in text.splitlines()]) for no, text in pages
    ]

    repeated: set[str] = set()
    if len(stripped_pages) >= 4:
        counts: dict[str, int] = {}
        for _, lines in stripped_pages:
            for line in set(l for l in lines if l):
                counts[line] = counts.get(line, 0) + 1
        repeated = {
            line
            for line, n in counts.items()
            if n / len(stripped_pages) >= REPEAT_LINE_THRESHOLD
        }

    page_number_re = re.compile(r"^(page\s+)?\d{1,4}(\s+of\s+\d{1,4})?$", re.IGNORECASE)

    cleaned = []
    for no, lines in stripped_pages:
        kept = [
            line
            for line in lines
            if line and line not in repeated and not page_number_re.match(line)
        ]
        cleaned.append((no, "\n".join(kept)))
    return cleaned


def _split_blocks(page_no: int, text: str) -> list[tuple[int, str]]:
    """Split page text into paragraph-ish blocks, force-splitting any block
    too large to ever fit in a chunk."""
    hard_limit = int(TARGET_TOKENS * 1.5 * 4)  # in characters
    blocks: list[tuple[int, str]] = []
    for raw in re.split(r"\n\s*\n", text):
        block = raw.strip()
        while len(block) > hard_limit:
            # cut at the last sentence end (or space) before the limit
            cut = max(block.rfind(". ", 0, hard_limit), block.rfind(" ", 0, hard_limit))
            if cut <= 0:
                cut = hard_limit
            blocks.append((page_no, block[: cut + 1].strip()))
            block = block[cut + 1 :].strip()
        if block:
            blocks.append((page_no, block))
    return blocks


def chunk_pages(pages: list[tuple[int, str]]) -> list[PreparedChunk]:
    """Accumulate blocks into ~TARGET_TOKENS chunks with overlap between
    consecutive chunks, tracking the page each chunk starts on."""
    blocks: list[tuple[int, str]] = []
    for page_no, text in pages:
        blocks.extend(_split_blocks(page_no, text))

    chunks: list[PreparedChunk] = []
    buf: list[str] = []
    buf_page: int | None = None
    buf_has_new_content = False  # False while buf holds only the overlap tail

    def flush(page_of_next: int) -> None:
        nonlocal buf, buf_page, buf_has_new_content
        content = "\n\n".join(buf).strip()
        chunks.append(PreparedChunk(len(chunks), buf_page or 1, content))
        tail = content[-OVERLAP_TOKENS * 4 :]
        buf, buf_page, buf_has_new_content = [tail], page_of_next, False

    for page_no, block in blocks:
        # If adding this block would blow well past the target, close the
        # current chunk first (only if it holds real content, not just the
        # overlap tail). Without this, page-sized blocks overshoot badly.
        projected = _est_tokens("\n\n".join([*buf, block]))
        if buf_has_new_content and projected > TARGET_TOKENS * 1.2:
            flush(page_of_next=page_no)
        if buf_page is None:
            buf_page = page_no
        buf.append(block)
        buf_has_new_content = True
        if _est_tokens("\n\n".join(buf)) >= TARGET_TOKENS:
            flush(page_of_next=page_no)

    # Flush the remainder — but only if it contains something beyond the
    # overlap tail, and isn't a meaningless crumb.
    remainder = "\n\n".join(buf).strip()
    if buf_has_new_content and _est_tokens(remainder) >= MIN_CHUNK_TOKENS:
        chunks.append(PreparedChunk(len(chunks), buf_page or 1, remainder))

    return chunks


def ingest_file(filename: str, data: bytes) -> tuple[int, list[PreparedChunk]]:
    """Full pipeline for one uploaded file → (page_count, chunks).

    Raises ExtractionError with a user-facing message on any failure.
    """
    lower = filename.lower()
    if lower.endswith(".pdf"):
        pages = extract_pdf_pages(data)
    elif lower.endswith((".txt", ".md")):
        text = data.decode("utf-8", errors="replace")
        pages = [(1, text)]  # plain text has no pages; call it all page 1
    else:
        raise ExtractionError("Upload a PDF, TXT or MD file.")

    pages = clean_pages(pages)
    chunks = chunk_pages(pages)
    if not chunks:
        raise ExtractionError("No usable text found in this file")
    return len(pages), chunks
