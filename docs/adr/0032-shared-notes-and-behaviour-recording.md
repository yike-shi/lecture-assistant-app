# 0032. Shared notes and consented behaviour recording

- Status: accepted
- Date: 2026-12-13

## Context

The site goes online for a few weeks with three lecture notes that were transcribed and
summarised outside the platform. Every registered user must be able to read them. The
owner wants to study how people use them: every click, every visit and how long it
lasted, and the time spent on each page of a note, per user.

The blueprint has no per-user behaviour view (teachers only see groups of five or more,
ADR 0029), and rule 6 forbids free text in events. This decision departs from the first
point, for administrators only, and keeps the second.

## Decision

### Notes

- `shared_notes` holds notes that belong to no course. Any active user may read them
  (`SHARED_NOTES_READ`); there is no enrolment.
- Pages are shown as images rendered once, before the import
  (`apps/api/scripts/render_note.swift`, then `python -m lecture_assistant.shared_notes
FOLDER`). The formulas look exactly like the PDF on every device, the browser needs no
  PDF library, and the site knows which page is being read. The text of each page is
  extracted with pypdf and given to screen readers.
- Operators import notes; there is no upload screen. The notes are not in the repository.
- The PDF itself cannot be downloaded: reading elsewhere could not be measured.

### Recording

- Users are asked once, on their first page after signing in. `users.tracking_consent`
  is null until they answer; notes open after an answer, whatever it is. The answer can
  be changed in Settings.
- Four events need consent (`EventDef.needs_consent`), checked by the API for every
  batch: `page.viewed` and `note.page_read` (active seconds), `note.opened` and
  `ui.clicked`. After a refusal every event from that user's browser is dropped, also the
  older usage events. Sign-in times and app sessions are still kept, as for everyone.
- Active time stops when the tab is hidden and 10 minutes after the last input
  (2 minutes until 2026-12-14, too short for a dense page read without scrolling). It is reported
  every 15 s, so little is lost when a browser closes.
- A click stores the kind of page, a code for what was clicked (`data-track`, or the kind
  of element), the position in percent and, inside a note, its page. It never stores the
  text of the element, the address or any id from it: buttons can contain names and links
  can contain invite tokens.
- Unsent events are discarded at sign-out, so they cannot reach the next user's account.

### Reading the data

- `/admin/behaviour` (`ADMIN_BEHAVIOUR_READ`, admins only) lists users with visits, active
  time and clicks, and shows one user's notes page by page. Four CSV files hold
  everything, for Excel. Opening one user and exporting are audited.
- A visit is an app session (ends at sign-out or after 30 minutes without requests).
- Retention, export and erasure of ADR 0029 cover these events.

### Sign-up without email confirmation

The hosted project has no mail server, and the notes must open straight after
registering. Email confirmation is switched off in that Supabase project. The sign-up form
signs in right after registering; where confirmation is on (local development, CI) that
attempt fails and the "check your email" page appears as before.

## Consequences

- Administrators see named behaviour data. Users are told so before they agree.
- With confirmation off, an address may belong to someone else, and a forgotten password
  cannot be reset by email.
- People who refuse appear in the list as "Refused", without figures.
- Figures come from raw events, not rollups. That is fine for a class; a large platform
  would need rollups.
