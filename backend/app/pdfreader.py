"""Reads a PDF in a process of its own.

A PDF can be made to hurt. A file of 100 KB kept our reader busy for 36 seconds
and took 670 MB of memory, on a server that has 512. Here it can only take down
its own reader: the server stays up and tells you what happened.

This file is both sides. The server calls read_apart(), which runs this file as a
script. The script sees the PDF and nothing else: no keys and no settings.
"""

import io
import json
import logging
import subprocess
import sys

logger = logging.getLogger(__name__)

MAX_PAGES = 2000  # a long textbook has about 1,500
MAX_TEXT = 10_000_000  # characters. That textbook has about 5 million
SECONDS = 150  # of computing. A book of 1,360 pages took 17
MEMORY = 300 * 1024 * 1024
PATIENCE = 18 * 60  # seconds on the clock. Render's free machine is slow

NO_PDF = "This file didn’t open as a PDF. It may be damaged, or have a password."
TOO_MUCH = "This PDF takes too long to read. Split it, and upload the chapters you need."


class Unreadable(Exception):
    """The message is for the person who uploaded the file."""


def read(data: bytes) -> list[str]:
    """The text of each page."""
    from pypdf import PdfReader

    try:
        pages = PdfReader(io.BytesIO(data)).pages
        count = len(pages)
    except Exception as exc:  # pypdf only notices a password at the second step
        raise Unreadable(NO_PDF) from exc
    if count > MAX_PAGES:
        raise Unreadable(
            f"This PDF has {count:,} pages, and the library takes up to {MAX_PAGES:,}. "
            "Split it and upload the chapters you need."
        )
    if not count:
        raise Unreadable("This PDF has no pages.")

    texts, total = [], 0
    for page in pages:
        try:
            text = page.extract_text() or ""
        except Exception:  # one broken page shouldn't cost you the book
            text = ""
        total += len(text)
        if total > MAX_TEXT:
            raise Unreadable(TOO_MUCH)
        texts.append(text)
    return texts


def read_apart(data: bytes, seconds: int = SECONDS) -> list[str]:
    try:
        # -I: ignore the environment, and don't look for modules in this folder,
        # where our email.py would stand in for Python's own.
        done = subprocess.run([sys.executable, "-I", __file__, str(seconds)], input=data, capture_output=True, env={}, timeout=PATIENCE)
    except subprocess.TimeoutExpired as exc:
        raise Unreadable(TOO_MUCH) from exc
    if done.returncode != 0:
        logger.warning("The PDF reader stopped with %s. %s", done.returncode, done.stderr[-300:])
        raise Unreadable(TOO_MUCH)
    reply = json.loads(done.stdout)
    if "problem" in reply:
        raise Unreadable(reply["problem"])
    return reply["pages"]


def _limit(seconds: int) -> None:
    try:
        import resource
    except ImportError:  # Windows has no such limits
        return
    resource.setrlimit(resource.RLIMIT_CPU, (seconds, seconds))
    try:
        resource.setrlimit(resource.RLIMIT_DATA, (MEMORY, MEMORY))
    except (ValueError, OSError):  # a Mac may refuse
        pass


if __name__ == "__main__":
    _limit(int(sys.argv[1]))
    try:
        answer = {"pages": read(sys.stdin.buffer.read())}
    except Unreadable as exc:
        answer = {"problem": str(exc)}
    sys.stdout.buffer.write(json.dumps(answer, ensure_ascii=False).encode("utf-8", "surrogatepass"))
