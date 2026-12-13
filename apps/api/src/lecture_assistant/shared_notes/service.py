"""Importing and locating shared notes."""

import json
import re
import uuid
from datetime import date
from pathlib import Path

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lecture_assistant.live.storage import AudioStore
from lecture_assistant.shared_notes.models import SharedNote
from lecture_assistant.slides.service import read_pages

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


class NoteInfo(BaseModel):
    """`note.json` in an import folder."""

    slug: str = Field(pattern=r"^[a-z0-9-]{1,64}$")
    course_title: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=200)
    lecture_date: date


class InvalidNoteFolderError(Exception):
    pass


def image_path(note_id: uuid.UUID, page: int) -> str:
    return f"shared-notes/{note_id}/{page:04d}.png"


def _images(folder: Path) -> list[Path]:
    return sorted(p for p in (folder / "pages").glob("*.png") if re.fullmatch(r"\d+", p.stem))


async def import_note(db: AsyncSession, store: AudioStore, folder: Path) -> SharedNote:
    """Create or replace the note in `folder`: `note.json`, `note.pdf` (for its text) and
    `pages/0001.png`, one image per page. The caller commits."""
    info = NoteInfo.model_validate(json.loads((folder / "note.json").read_text("utf-8")))
    texts = read_pages((folder / "note.pdf").read_bytes())
    images = [path.read_bytes() for path in _images(folder)]
    if len(images) != len(texts) or not images:
        raise InvalidNoteFolderError(f"{len(images)} images for {len(texts)} pages")
    if not all(image.startswith(PNG_MAGIC) for image in images):
        raise InvalidNoteFolderError("pages must be PNG images")

    note = await db.scalar(select(SharedNote).where(SharedNote.slug == info.slug))
    if note is None:
        note = SharedNote(id=uuid.uuid4(), slug=info.slug)
        db.add(note)
    note.course_title = info.course_title
    note.title = info.title
    note.lecture_date = info.lecture_date
    note.page_count = len(images)
    note.pages = texts
    for number, image in enumerate(images, start=1):
        await store.put(image_path(note.id, number), image)
    await db.flush()
    return note
