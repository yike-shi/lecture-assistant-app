"""Behaviour recording: consent, storage, the admin view and its CSV files (ADR 0032)."""

import csv
import io
import uuid
from datetime import date
from typing import Any
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from lecture_assistant.analytics.behaviour import to_csv
from lecture_assistant.auth.models import Role
from lecture_assistant.shared_notes.models import SharedNote
from tests.conftest import AppUser, MakeUser
from tests.helpers import audit, events
from tests.test_sessions_and_events import event


def click(**overrides: object) -> dict[str, object]:
    properties = {"page": "home", "target": "link.note", "x": 40, "y": 60, **overrides}
    return event("ui.clicked", properties=properties)


async def consent(client: httpx.AsyncClient, user: AppUser, value: bool) -> dict[str, Any]:
    response = await client.patch(
        "/api/v1/me", headers=user.headers, json={"tracking_consent": value}
    )
    assert response.status_code == 200, response.text
    data: dict[str, Any] = response.json()
    return data


async def send(
    client: httpx.AsyncClient, user: AppUser, *items: dict[str, object]
) -> dict[str, int]:
    response = await client.post(
        "/api/v1/events", headers=user.headers, json={"events": list(items)}
    )
    assert response.status_code == 202, response.text
    data: dict[str, int] = response.json()
    return data


async def test_nothing_is_recorded_before_the_user_agrees(
    client: httpx.AsyncClient, db: AsyncSession, make_user: MakeUser
) -> None:
    user = await make_user(Role.STUDENT)
    me = await client.get("/api/v1/me", headers=user.headers)
    assert me.json()["tracking_consent"] is None

    assert await send(client, user, click(), event()) == {"accepted": 1, "dropped": 1}
    assert (await consent(client, user, True))["tracking_consent"] is True
    assert await send(client, user, click()) == {"accepted": 1, "dropped": 0}
    assert len(await events(db, "ui.clicked")) == 1


async def test_refusing_stops_every_event_from_the_browser(
    client: httpx.AsyncClient, db: AsyncSession, make_user: MakeUser
) -> None:
    user = await make_user(Role.STUDENT)
    await consent(client, user, True)
    await consent(client, user, False)

    assert await send(client, user, click(), event()) == {"accepted": 0, "dropped": 2}
    assert await events(db, "ui.clicked") == []
    assert await events(db, "notes.read") == []


async def test_clicks_hold_codes_never_text(
    client: httpx.AsyncClient, db: AsyncSession, make_user: MakeUser
) -> None:
    user = await make_user(Role.STUDENT)
    await consent(client, user, True)

    result = await send(client, user, click(target="Remove Sam"), click(text="Sam", x=3))

    assert result == {"accepted": 1, "dropped": 1}
    (stored,) = await events(db, "ui.clicked")
    assert stored.properties == {"page": "home", "target": "link.note", "x": 3, "y": 60}


async def _read_a_note(
    client: httpx.AsyncClient, db: AsyncSession, make_user: MakeUser
) -> tuple[AppUser, AppUser, SharedNote]:
    note = SharedNote(
        id=uuid.uuid4(),
        slug="logic",
        course_title="Logic",
        title="Roles",
        lecture_date=date(2026, 12, 7),
        page_count=3,
        pages=["a", "b", "c"],
    )
    db.add(note)
    await db.commit()
    reader = await make_user(Role.STUDENT)
    admin = await make_user(Role.ADMIN)
    await consent(client, reader, True)
    noted = {"note": str(note.id)}
    result = await send(
        client,
        reader,
        event("note.opened", properties=noted),
        event("note.page_read", properties={**noted, "page": 1, "seconds": 30}),
        event("note.page_read", properties={**noted, "page": 1, "seconds": 12}),
        event("note.page_read", properties={**noted, "page": 3, "seconds": 5}),
        event("page.viewed", properties={"page": "note", "seconds": 50}),
        click(page="note", target="page", note=str(note.id), note_page=3),
    )
    assert result == {"accepted": 6, "dropped": 0}
    return reader, admin, note


async def test_admins_see_each_users_visits_pages_and_clicks(
    client: httpx.AsyncClient, db: AsyncSession, make_user: MakeUser
) -> None:
    reader, admin, note = await _read_a_note(client, db, make_user)

    listed = await client.get("/api/v1/admin/behaviour", headers=admin.headers)
    detail = await client.get(f"/api/v1/admin/behaviour/users/{reader.id}", headers=admin.headers)

    assert listed.status_code == 200, listed.text
    by_id = {row["id"]: row for row in listed.json()["users"]}
    row = by_id[str(reader.id)]
    assert (row["visits"], row["seconds"], row["clicks"], row["notes"]) == (1, 50, 1, 1)
    assert by_id[str(admin.id)]["tracking_consent"] is None
    assert by_id[str(admin.id)]["visits"] == 0

    assert detail.status_code == 200, detail.text
    data = detail.json()
    (read,) = data["notes"]
    assert (read["note_id"], read["opened"], read["seconds"]) == (str(note.id), 1, 47)
    assert read["pages"] == [{"page": 1, "seconds": 42}, {"page": 3, "seconds": 5}]
    (visit,) = data["visits"]
    assert (visit["seconds"], visit["clicks"]) == (50, 1)
    assert visit["started_at"] < visit["last_active_at"]
    (clicked,) = data["clicks"]
    assert (clicked["note"], clicked["note_page"], clicked["target"]) == ("Roles", 3, "page")
    (entry,) = await audit(db, "behaviour.viewed")
    assert (entry.actor_id, entry.target_id) == (admin.id, str(reader.id))


async def test_csv_files_hold_the_same_figures(
    client: httpx.AsyncClient, db: AsyncSession, make_user: MakeUser
) -> None:
    reader, admin, _ = await _read_a_note(client, db, make_user)

    files = {}
    for kind in ("users", "visits", "pages", "events"):
        response = await client.get(
            "/api/v1/admin/behaviour/export", params={"kind": kind}, headers=admin.headers
        )
        assert response.status_code == 200, response.text
        assert response.headers["content-type"].startswith("text/csv")
        files[kind] = list(csv.DictReader(io.StringIO(response.text.removeprefix("﻿"))))

    assert {row["email"] for row in files["users"]} == {reader.email, admin.email}
    assert [row["seconds"] for row in files["visits"]] == ["50"]
    assert [(row["page"], row["seconds"]) for row in files["pages"]] == [("1", "42"), ("3", "5")]
    assert len(files["events"]) == 6
    read = [r for r in files["events"] if r["event_name"] == "note.page_read"]
    assert sorted(r["note_page"] for r in read) == ["1", "1", "3"]
    assert len(await audit(db, "behaviour.exported")) == 4


def test_csv_cells_cannot_run_as_formulas() -> None:
    content = to_csv(["name"], [["=1+1"], ["Zoë"]], ZoneInfo("Europe/Paris"))
    assert content == "﻿name\r\n'=1+1\r\nZoë\r\n"
