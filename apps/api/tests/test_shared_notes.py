"""Shared notes: importing a prepared folder and reading it (ADR 0032)."""

import json
from pathlib import Path

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from lecture_assistant.auth.models import Role
from lecture_assistant.core.config import Settings
from lecture_assistant.live.storage import LocalAudioStore
from lecture_assistant.shared_notes.service import (
    PNG_MAGIC,
    InvalidNoteFolderError,
    import_note,
)
from tests.conftest import MakeUser, make_settings
from tests.test_uploads import pdf


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return make_settings(audio_store_dir=tmp_path / "audio")


def note_folder(root: Path, *texts: str, images: int | None = None, **info: str) -> Path:
    folder = root / "note"
    (folder / "pages").mkdir(parents=True, exist_ok=True)
    values = {
        "slug": "logic",
        "course_title": "Logic",
        "title": "Description logics",
        "lecture_date": "2026-12-07",
        **info,
    }
    (folder / "note.json").write_text(json.dumps(values))
    (folder / "note.pdf").write_bytes(pdf(*texts))
    for number in range(1, (len(texts) if images is None else images) + 1):
        (folder / "pages" / f"{number:04d}.png").write_bytes(PNG_MAGIC + bytes([number]))
    return folder


async def test_every_user_reads_an_imported_note(
    client: httpx.AsyncClient,
    db: AsyncSession,
    make_user: MakeUser,
    settings: Settings,
    tmp_path: Path,
) -> None:
    store = LocalAudioStore(settings.audio_store_dir)
    note = await import_note(db, store, note_folder(tmp_path, "Concepts", "Roles"))
    await db.commit()
    reader = await make_user(Role.STUDENT)

    listed = await client.get("/api/v1/shared-notes", headers=reader.headers)
    detail = await client.get(f"/api/v1/shared-notes/{note.id}", headers=reader.headers)
    page = await client.get(f"/api/v1/shared-notes/{note.id}/pages/2", headers=reader.headers)
    beyond = await client.get(f"/api/v1/shared-notes/{note.id}/pages/3", headers=reader.headers)

    (item,) = listed.json()["items"]
    assert (item["title"], item["page_count"]) == ("Description logics", 2)
    assert "pages" not in item
    assert detail.json()["pages"] == ["Concepts", "Roles"]
    assert page.headers["content-type"] == "image/png"
    assert page.content == PNG_MAGIC + b"\x02"
    assert beyond.status_code == 404


async def test_importing_the_same_slug_replaces_the_note(
    db: AsyncSession, settings: Settings, tmp_path: Path
) -> None:
    store = LocalAudioStore(settings.audio_store_dir)
    first = await import_note(db, store, note_folder(tmp_path / "a", "One", "Two"))
    first_id = first.id
    again = await import_note(db, store, note_folder(tmp_path / "b", "New", title="Second"))

    assert again.id == first_id
    assert (again.title, again.page_count, again.pages) == ("Second", 1, ["New"])


async def test_images_must_match_the_pages(
    db: AsyncSession, settings: Settings, tmp_path: Path
) -> None:
    store = LocalAudioStore(settings.audio_store_dir)
    with pytest.raises(InvalidNoteFolderError):
        await import_note(db, store, note_folder(tmp_path, "One", "Two", images=1))
