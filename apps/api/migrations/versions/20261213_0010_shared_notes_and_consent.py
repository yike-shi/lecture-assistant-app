"""Shared notes and consent to behaviour recording (ADR 0032).

`users.tracking_consent` is null until the user answers, then true or false.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-13 10:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("tracking_consent", sa.Boolean(), nullable=True))
    op.add_column(
        "users", sa.Column("tracking_consent_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.create_table(
        "shared_notes",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("course_title", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("lecture_date", sa.Date(), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=False),
        sa.Column("pages", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("page_count > 0", name=op.f("ck_shared_notes_page_count")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_shared_notes")),
        sa.UniqueConstraint("slug", name=op.f("uq_shared_notes_slug")),
    )
    # Same defense in depth as 0001: RLS on, nothing for Supabase's public client roles.
    op.execute("alter table public.shared_notes enable row level security")
    op.execute(
        """
        do $do$
        declare r text;
        begin
          foreach r in array array['anon', 'authenticated'] loop
            if exists (select 1 from pg_roles where rolname = r) then
              execute format('revoke all on public.shared_notes from %I', r);
            end if;
          end loop;
        end
        $do$;
        """
    )


def downgrade() -> None:
    op.drop_table("shared_notes")
    op.drop_column("users", "tracking_consent_at")
    op.drop_column("users", "tracking_consent")
