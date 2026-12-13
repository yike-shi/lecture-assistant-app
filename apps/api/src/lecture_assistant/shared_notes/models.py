"""Shared notes: one row per document, its pages stored as images (ADR 0032)."""

import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, Integer, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from lecture_assistant.core.db import Base


class SharedNote(Base):
    __tablename__ = "shared_notes"
    __table_args__ = (CheckConstraint("page_count > 0", name="page_count"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    # Stable name chosen by the operator: importing the same slug again replaces the note.
    slug: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    course_title: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    lecture_date: Mapped[date] = mapped_column(Date, nullable=False)
    page_count: Mapped[int] = mapped_column(Integer, nullable=False)
    # The text of each page, in order: the text alternative of the page images.
    pages: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
