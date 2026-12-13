"""Reading shared notes. Any signed-in user may read every note (ADR 0032)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Path
from fastapi.responses import FileResponse
from sqlalchemy import select

from lecture_assistant.auth.deps import authorize
from lecture_assistant.core.deps import DbSession, SettingsDep
from lecture_assistant.core.errors import NotFoundError
from lecture_assistant.live.storage import LocalAudioStore
from lecture_assistant.policy import Action, Principal
from lecture_assistant.shared_notes.models import SharedNote
from lecture_assistant.shared_notes.schemas import SharedNoteDetail, SharedNoteList, SharedNoteOut
from lecture_assistant.shared_notes.service import image_path

router = APIRouter(prefix="/api/v1/shared-notes", tags=["shared-notes"])

Reader = Annotated[Principal, Depends(authorize(Action.SHARED_NOTES_READ))]


@router.get("", operation_id="listSharedNotes")
async def list_shared_notes(db: DbSession, _user: Reader) -> SharedNoteList:
    rows = await db.scalars(
        select(SharedNote).order_by(SharedNote.lecture_date.desc(), SharedNote.course_title)
    )
    return SharedNoteList(items=[SharedNoteOut.model_validate(row) for row in rows])


@router.get("/{note_id}", operation_id="getSharedNote")
async def get_shared_note(db: DbSession, _user: Reader, note_id: uuid.UUID) -> SharedNoteDetail:
    note = await db.get(SharedNote, note_id)
    if note is None:
        raise NotFoundError()
    return SharedNoteDetail.model_validate(note)


@router.get(
    "/{note_id}/pages/{page}",
    operation_id="getSharedNotePage",
    response_class=FileResponse,
    responses={200: {"content": {"image/png": {}}}},
)
async def get_shared_note_page(
    db: DbSession,
    settings: SettingsDep,
    _user: Reader,
    note_id: uuid.UUID,
    page: Annotated[int, Path(ge=1, le=300)],
) -> FileResponse:
    """One page as an image."""
    note = await db.get(SharedNote, note_id)
    if note is None or page > note.page_count:
        raise NotFoundError()
    path = LocalAudioStore(settings.audio_store_dir).local_path(image_path(note_id, page))
    if not path.is_file():
        raise NotFoundError()
    return FileResponse(
        path, media_type="image/png", headers={"Cache-Control": "private, no-store"}
    )
