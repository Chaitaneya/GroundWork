"""Work that a restart cut off.

Reading a file and writing cards happen inside the web server. When Render
restarts it halfway, nobody comes back for that work, and its row would say
"running" for good: the page waits forever, and the topic refuses to start
again. So after a while we call it failed. If the work was only slow, it writes
over that when it's done.
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Document, GenerationJob

WRITING = timedelta(minutes=5)
READING = timedelta(minutes=20)  # a long textbook on Render's free machine


def started_after(limit: timedelta) -> datetime:
    return datetime.now(timezone.utc) - limit


def still_reading(db: Session, topic_id: int) -> bool:
    """Is one of this topic's files waiting for its turn, or being read right now?"""
    waiting = select(Document.id).where(
        Document.topic_id == topic_id, Document.status == "processing", Document.created_at > started_after(READING)
    )
    return db.scalar(waiting.limit(1)) is not None


def nothing_to_read(db: Session, topic_id: int) -> str:
    if still_reading(db, topic_id):
        return "We’re still reading your file. Try again in a moment."
    return "This topic has nothing to read yet. Add a file first."


def give_up_on_old(db: Session, rows: list[Document] | list[GenerationJob]) -> None:
    changed = False
    for row in rows:
        reading = isinstance(row, Document)
        if row.status not in ("processing", "queued", "running"):
            continue
        if row.created_at > started_after(READING if reading else WRITING):
            continue
        row.status = "failed"
        row.error = (
            "Our server restarted while it read this. Delete it and add it again."
            if reading
            else "Our server restarted while the AI was writing. Try again."
        )
        changed = True
    if changed:
        db.commit()
