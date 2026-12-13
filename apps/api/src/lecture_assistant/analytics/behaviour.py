"""What each user did on the site, for administrators (ADR 0032).

Built from the raw events of users who agreed to be recorded. Times are active seconds:
the browser stops counting when the tab is hidden or the user has been idle.
"""

import csv
import io
import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from lecture_assistant.analytics.schemas import (
    BehaviourClick,
    BehaviourNote,
    BehaviourPage,
    BehaviourReport,
    BehaviourUser,
    BehaviourUserDetail,
    BehaviourVisit,
)

NAMES = "('page.viewed', 'ui.clicked', 'note.opened', 'note.page_read')"
MAX_LISTED = 200  # visits and clicks on the page; the CSV files hold everything

USERS = f"""
select u.id, u.full_name, u.email, u.tracking_consent, u.created_at,
       coalesce(e.visits, 0) as visits, coalesce(e.seconds, 0) as seconds,
       coalesce(e.clicks, 0) as clicks, coalesce(e.notes, 0) as notes, e.last_active_at
from users u
left join (
  select user_id,
         count(distinct session_id) as visits,
         sum((properties->>'seconds')::int) filter (where event_name = 'page.viewed') as seconds,
         count(*) filter (where event_name = 'ui.clicked') as clicks,
         count(distinct properties->>'note') filter (where event_name = 'note.opened') as notes,
         max(occurred_at) as last_active_at
  from analytics_events
  where event_name in {NAMES} and user_id is not null
  group by user_id
) e on e.user_id = u.id
where cast(:user as uuid) is null or u.id = cast(:user as uuid)
order by e.last_active_at desc nulls last, u.created_at desc
"""  # noqa: S608 - constant fragment only

# A dwell event is sent when its seconds have passed, so the visit began that much earlier.
VISITS = f"""
select e.user_id, u.full_name, u.email, e.session_id,
       min(e.occurred_at - make_interval(secs => coalesce((e.properties->>'seconds')::int, 0)))
         as started_at,
       max(e.occurred_at) as last_active_at,
       coalesce(sum((e.properties->>'seconds')::int)
         filter (where e.event_name = 'page.viewed'), 0) as seconds,
       count(*) filter (where e.event_name = 'ui.clicked') as clicks
from analytics_events e join users u on u.id = e.user_id
where e.event_name in {NAMES} and (cast(:user as uuid) is null or e.user_id = cast(:user as uuid))
group by e.user_id, u.full_name, u.email, e.session_id
order by started_at desc
"""  # noqa: S608 - constant fragment only

NOTE_PAGES = """
select e.user_id, u.full_name, u.email, n.id as note_id, n.course_title, n.title, n.page_count,
       (e.properties->>'page')::int as page, sum((e.properties->>'seconds')::int) as seconds
from analytics_events e
join users u on u.id = e.user_id
join shared_notes n on n.id = cast(e.properties->>'note' as uuid)
where e.event_name = 'note.page_read'
  and (cast(:user as uuid) is null or e.user_id = cast(:user as uuid))
group by e.user_id, u.full_name, u.email, n.id, page
order by u.email, n.lecture_date desc, n.title, page
"""

NOTE_OPENS = """
select n.id as note_id, n.course_title, n.title, n.page_count, count(*) as opened
from analytics_events e
join shared_notes n on n.id = cast(e.properties->>'note' as uuid)
where e.event_name = 'note.opened' and e.user_id = :user
group by n.id order by n.lecture_date desc, n.title
"""

EVENTS = f"""
select e.user_id, u.full_name, u.email, e.session_id, e.occurred_at, e.event_name,
       e.properties->>'page' as page, n.title as note,
       coalesce(e.properties->>'note_page',
                case when e.event_name = 'note.page_read' then e.properties->>'page' end)
         as note_page,
       e.properties->>'target' as target, e.properties->>'x' as x, e.properties->>'y' as y,
       e.properties->>'seconds' as seconds
from analytics_events e
join users u on u.id = e.user_id
left join shared_notes n on n.id = cast(e.properties->>'note' as uuid)
where e.event_name in {NAMES}
  and (cast(:user as uuid) is null or e.user_id = cast(:user as uuid))
  and (cast(:name as text) is null or e.event_name = :name)
order by e.occurred_at desc
limit cast(:limit as int)
"""  # noqa: S608 - constant fragment only


async def _users(db: AsyncSession, user_id: uuid.UUID | None) -> list[BehaviourUser]:
    rows = await db.execute(text(USERS), {"user": user_id})
    return [BehaviourUser.model_validate(row._asdict()) for row in rows]


async def report(db: AsyncSession) -> BehaviourReport:
    return BehaviourReport(users=await _users(db, None))


async def user_detail(db: AsyncSession, user_id: uuid.UUID) -> BehaviourUserDetail | None:
    users = await _users(db, user_id)
    if not users:
        return None
    params = {"user": user_id}
    notes = {
        row.note_id: BehaviourNote(
            note_id=row.note_id,
            course_title=row.course_title,
            title=row.title,
            page_count=row.page_count,
            opened=row.opened,
            seconds=0,
            pages=[],
        )
        for row in await db.execute(text(NOTE_OPENS), params)
    }
    for row in await db.execute(text(NOTE_PAGES), params):
        note = notes.setdefault(
            row.note_id,
            BehaviourNote(
                note_id=row.note_id,
                course_title=row.course_title,
                title=row.title,
                page_count=row.page_count,
                opened=0,
                seconds=0,
                pages=[],
            ),
        )
        note.pages.append(BehaviourPage(page=row.page, seconds=row.seconds))
        note.seconds += row.seconds
    visits = (await db.execute(text(VISITS), params)).all()[:MAX_LISTED]
    clicks = await db.execute(
        text(EVENTS), {"user": user_id, "name": "ui.clicked", "limit": MAX_LISTED}
    )
    return BehaviourUserDetail(
        user=users[0],
        notes=list(notes.values()),
        visits=[BehaviourVisit.model_validate(row._asdict()) for row in visits],
        clicks=[BehaviourClick.model_validate(row._asdict()) for row in clicks],
    )


ExportKind = Literal["users", "visits", "pages", "events"]


def _cell(value: object, zone: ZoneInfo) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.astimezone(zone).strftime("%Y-%m-%d %H:%M:%S")
    result = str(value)
    # Names are chosen by users: a leading = + - @ would run as a formula in Excel.
    return f"'{result}" if result.startswith(("=", "+", "-", "@", "\t", "\r")) else result


def to_csv(head: Sequence[str], rows: Sequence[Sequence[object]], zone: ZoneInfo) -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(head)
    writer.writerows([_cell(value, zone) for value in row] for row in rows)
    return "﻿" + out.getvalue()  # the BOM makes Excel read UTF-8


COLUMNS: dict[ExportKind, list[str]] = {
    "users": [
        "full_name", "email", "tracking_consent", "created_at", "visits", "seconds",
        "clicks", "notes", "last_active_at",
    ],
    "visits": [
        "full_name", "email", "session_id", "started_at", "last_active_at", "seconds", "clicks",
    ],
    "pages": ["full_name", "email", "course_title", "title", "page", "seconds"],
    "events": [
        "full_name", "email", "session_id", "occurred_at", "event_name", "page", "note",
        "note_page", "target", "x", "y", "seconds",
    ],
}  # fmt: skip
QUERIES: dict[ExportKind, str] = {
    "users": USERS,
    "visits": VISITS,
    "pages": NOTE_PAGES,
    "events": EVENTS,
}


async def export_csv(db: AsyncSession, kind: ExportKind, timezone: str) -> str:
    params: dict[str, object] = {"user": None}
    if kind == "events":
        params |= {"name": None, "limit": None}
    rows = (await db.execute(text(QUERIES[kind]), params)).mappings().all()
    columns = COLUMNS[kind]
    return to_csv(columns, [[row[c] for c in columns] for row in rows], ZoneInfo(timezone))
