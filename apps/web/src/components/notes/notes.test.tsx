import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Protected } from "@/components/auth/protected";
import type { Analytics } from "@/lib/analytics";
import * as context from "@/lib/analytics-context";
import { createMemoryStore } from "@/lib/auth/token-store";
import { fakeApi, ME_STUDENT } from "@/test/fake-api";
import { renderWithProviders } from "@/test/render";

import { NoteList } from "./note-list";
import { NotePage } from "./note-page";

const NOTE = {
  id: "00000000-0000-4000-8000-0000000000a1",
  course_title: "Logic",
  title: "Description logics",
  lecture_date: "2026-12-07",
  page_count: 3,
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => `/notes/00000000-0000-4000-8000-0000000000a1`,
}));

function setup(consent: boolean | null, ui = <NotePage noteId={NOTE.id} />) {
  let me = { ...ME_STUDENT, tracking_consent: consent } as Record<string, unknown>;
  const api = fakeApi({
    "GET /api/v1/me": () => ({ body: me }),
    "PATCH /api/v1/me": (call) => {
      me = { ...me, ...(call.body as object) };
      return { body: me };
    },
    "GET /api/v1/shared-notes": () => ({ body: { items: [NOTE] } }),
    [`GET /api/v1/shared-notes/${NOTE.id}`]: () => ({
      body: { ...NOTE, pages: ["First text", "Second text", "Third text"] },
    }),
    [`GET /api/v1/shared-notes/${NOTE.id}/pages/1`]: () => ({ body: "image" }),
    [`GET /api/v1/shared-notes/${NOTE.id}/pages/2`]: () => ({ body: "image" }),
  });
  const track = vi.fn<Analytics["track"]>();
  const analytics = {
    track,
    flush: vi.fn(() => Promise.resolve()),
    flushWithBeacon: vi.fn(),
  } as unknown as Analytics;
  vi.spyOn(context, "useOptionalAnalytics").mockReturnValue(analytics);
  const store = createMemoryStore({
    accessToken: "a",
    refreshToken: "r",
    expiresAt: Date.now() + 3_600_000,
  });
  const view = renderWithProviders(<Protected>{ui}</Protected>, {
    auth: { store, client: api.client },
  });
  return { api, track, ...view };
}

const names = (track: ReturnType<typeof setup>["track"]) => track.mock.calls.map(([name]) => name);

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Object.assign(URL, { createObjectURL: () => "blob:page", revokeObjectURL: vi.fn() });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("NoteList", () => {
  it("links every note", async () => {
    setup(false, <NoteList />);
    const link = await screen.findByRole("link", { name: /Description logics/ });
    expect(link).toHaveAttribute("href", `/notes/${NOTE.id}`);
    expect(link).toHaveTextContent("3 pages");
  });
});

describe("NotePage", () => {
  it("asks for consent first, then shows the pages and records", async () => {
    const { api, track } = setup(null);
    expect(await screen.findByText(/Answer the question above/)).toBeInTheDocument();
    expect(names(track)).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "I agree" }));

    expect(await screen.findByRole("img", { name: "Page 1 of 3" })).toBeInTheDocument();
    expect(screen.getByText("Third text")).toBeInTheDocument();
    expect(api.calls.some((call) => call.path.endsWith("/pages/3"))).toBe(false); // not near yet
    expect(track).toHaveBeenCalledWith("note.opened", { note: NOTE.id }, expect.anything());

    fireEvent.click(screen.getByRole("img", { name: "Page 1 of 3" }));
    expect(track).toHaveBeenLastCalledWith(
      "ui.clicked",
      expect.objectContaining({ page: "note", target: "page", note: NOTE.id, note_page: 1 }),
    );
  });

  it("shows the notes but records nothing after a refusal", async () => {
    const { track } = setup(null);
    await userEvent.click(await screen.findByRole("button", { name: "No, do not record" }));

    const image = await screen.findByRole("img", { name: "Page 1 of 3" });
    fireEvent.click(image);

    expect(screen.queryByText("May we record how you use this site?")).not.toBeInTheDocument();
    expect(names(track)).toEqual([]);
  });

  it("reports the active seconds of the page and of the site page", async () => {
    let time = 0;
    let scrolled = 0;
    vi.spyOn(performance, "now").mockImplementation(() => time);
    // jsdom has no layout: every note page is 1000 px high.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      return new DOMRect(0, (Number(this.dataset.notePage ?? 1) - 1) * 1000 - scrolled, 700, 1000);
    });
    const { track, unmount } = setup(true);
    await screen.findByRole("img", { name: "Page 1 of 3" });
    await waitFor(() => expect(names(track)).toContain("note.opened"));

    act(() => {
      time += 42_000;
      scrolled = 1000;
      fireEvent.scroll(window);
    });
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    time += 10_000;
    unmount();

    expect(track).toHaveBeenCalledWith(
      "note.page_read",
      { note: NOTE.id, page: 1, seconds: 42 },
      expect.anything(),
    );
    expect(track).toHaveBeenCalledWith(
      "note.page_read",
      { note: NOTE.id, page: 2, seconds: 10 },
      expect.anything(),
    );
    expect(track).toHaveBeenCalledWith(
      "page.viewed",
      { page: "note", seconds: 52 },
      expect.anything(),
    );
  });
});
