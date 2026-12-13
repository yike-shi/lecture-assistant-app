import uuid
from datetime import date

from pydantic import BaseModel, ConfigDict


class SharedNoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_title: str
    title: str
    lecture_date: date
    page_count: int


class SharedNoteDetail(SharedNoteOut):
    # Text of each page, in order, for people who cannot read the page images.
    pages: list[str]


class SharedNoteList(BaseModel):
    items: list[SharedNoteOut]
