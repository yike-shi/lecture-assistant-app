/**
 * Behaviour recording (ADR 0032), only for users who agreed: active seconds per page and
 * a code for every click. Never text from the page, so names and course content stay out.
 */

export type SitePage =
  | "home"
  | "note"
  | "courses"
  | "course"
  | "lecture"
  | "live"
  | "transcript"
  | "materials"
  | "study"
  | "activity"
  | "recorder"
  | "settings"
  | "admin"
  | "other";

const LECTURE_PAGES: Record<string, SitePage> = {
  live: "live",
  transcript: "transcript",
  materials: "materials",
  flashcards: "study",
};

/** The kind of page behind a path. Ids and invite tokens in the path are left out. */
export function sitePage(pathname: string): SitePage {
  const [first, second, third] = pathname.split("/").filter(Boolean);
  switch (first) {
    case undefined:
      return "home";
    case "notes":
      return "note";
    case "courses":
      return second ? "course" : "courses";
    case "lectures":
      return (third && LECTURE_PAGES[third]) || "lecture";
    case "activity":
    case "recorder":
    case "settings":
    case "admin":
      return first;
    default:
      return "other";
  }
}

/** What was clicked, as a code: `data-track` when set, else the kind of element. */
export function clickTarget(element: Element): string {
  const hit = element.closest<HTMLElement>(
    "[data-track], a[href], button, [role=button], summary, input, select, textarea, label, [data-note-page]",
  );
  if (!hit) return "background";
  if (hit.dataset.track) return hit.dataset.track;
  if (hit instanceof HTMLAnchorElement) {
    const url = new URL(hit.href, window.location.href);
    return url.origin === window.location.origin
      ? `link.${sitePage(url.pathname)}`
      : "link.external";
  }
  if (hit.matches("button, [role=button], summary")) return "button";
  if (hit.matches("input, select, textarea, label")) return "field";
  return "page";
}

const percent = (value: number, size: number) =>
  size > 0 ? Math.round(Math.min(100, Math.max(0, (value / size) * 100))) : 0;

export interface ClickProperties extends Record<string, string | number | boolean> {
  page: SitePage;
  target: string;
  x: number;
  y: number;
}

export function clickProperties(event: MouseEvent, pathname: string): ClickProperties | null {
  if (!(event.target instanceof Element)) return null;
  const properties: ClickProperties = {
    page: sitePage(pathname),
    target: clickTarget(event.target),
    x: percent(event.clientX, window.innerWidth),
    y: percent(event.clientY, window.innerHeight),
  };
  const notePage = event.target.closest<HTMLElement>("[data-note-page]");
  if (notePage?.dataset.note) {
    properties.note = notePage.dataset.note;
    properties.note_page = Number(notePage.dataset.notePage);
  }
  return properties;
}

/** Without any input for this long, the user is taken to be away. Long on purpose: a dense
 * page can be read for many minutes without touching anything. */
export const IDLE_MS = 600_000;

/** Counts active time: only while `setVisible(true)`, and at most `IDLE_MS` after the last
 * sign of activity. `take` returns the whole seconds counted since the last `take`. */
export function createActiveTimer(now: () => number, visible: boolean) {
  let since = visible ? now() : null;
  let lastActivity = now();
  let counted = 0;

  function settle() {
    if (since === null) return;
    const end = Math.min(now(), lastActivity + IDLE_MS);
    if (end > since) counted += end - since;
    since = now();
  }

  return {
    activity() {
      settle();
      lastActivity = now();
    },
    setVisible(value: boolean) {
      settle();
      since = value ? now() : null;
      if (value) lastActivity = now();
    },
    take(): number {
      settle();
      const seconds = Math.floor(counted / 1000);
      counted -= seconds * 1000;
      return seconds;
    },
  };
}
