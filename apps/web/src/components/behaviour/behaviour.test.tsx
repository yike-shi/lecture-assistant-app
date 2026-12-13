import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createMemoryStore } from "@/lib/auth/token-store";
import { fakeApi, ME_STUDENT } from "@/test/fake-api";
import { renderWithProviders } from "@/test/render";

import { BehaviourPage, UserBehaviourPage } from "./behaviour-page";
import { ConsentSettings } from "./consent";

const USER = {
  id: ME_STUDENT.id,
  full_name: "Sam Student",
  email: "student@example.com",
  tracking_consent: true,
  created_at: "2026-12-01T10:00:00Z",
  visits: 2,
  seconds: 125,
  clicks: 9,
  notes: 1,
  last_active_at: "2026-12-13T10:00:00Z",
};

function setup(ui: React.ReactElement, routes: Parameters<typeof fakeApi>[0]) {
  const api = fakeApi(routes);
  const store = createMemoryStore({
    accessToken: "a",
    refreshToken: "r",
    expiresAt: Date.now() + 3_600_000,
  });
  renderWithProviders(ui, { auth: { store, client: api.client } });
  return api;
}

afterEach(() => vi.restoreAllMocks());

describe("BehaviourPage", () => {
  it("lists the users and downloads a file", async () => {
    const api = setup(<BehaviourPage />, {
      "GET /api/v1/admin/behaviour": () => ({
        body: { users: [USER, { ...USER, id: "x", full_name: "Ann", tracking_consent: null }] },
      }),
      "GET /api/v1/admin/behaviour/export": () => ({ body: "csv" }),
    });
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:csv"), revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const link = await screen.findByRole("link", { name: "Sam Student" });
    expect(link).toHaveAttribute("href", `/admin/behaviour/${USER.id}`);
    expect(screen.getAllByText("2 min 5 s")).toHaveLength(2);
    expect(screen.getByText("Not answered")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Every click and action" }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(api.calls.at(-1)?.path).toBe("/api/v1/admin/behaviour/export?kind=events");
  });
});

describe("UserBehaviourPage", () => {
  it("shows the time on every page, visits and clicks", async () => {
    setup(<UserBehaviourPage userId={USER.id} />, {
      [`GET /api/v1/admin/behaviour/users/${USER.id}`]: () => ({
        body: {
          user: USER,
          notes: [
            {
              note_id: "n",
              course_title: "Logic",
              title: "Roles",
              page_count: 2,
              opened: 3,
              seconds: 61,
              pages: [{ page: 2, seconds: 61 }],
            },
          ],
          visits: [
            {
              started_at: "2026-12-13T09:00:00Z",
              last_active_at: "2026-12-13T10:00:00Z",
              seconds: 100,
              clicks: 9,
            },
          ],
          clicks: [
            {
              occurred_at: "2026-12-13T09:30:00Z",
              page: "note",
              target: "page",
              note: "Roles",
              note_page: 2,
            },
          ],
        },
      }),
    });

    expect(await screen.findByRole("heading", { name: "Logic" })).toBeInTheDocument();
    expect(screen.getByText(/Opened 3 times · 1 min 1 s/)).toBeInTheDocument();
    expect(screen.getByText("Page 1").closest("li")).toHaveTextContent("0 s");
    expect(screen.getByText("Page 2").closest("li")).toHaveTextContent("1 min 1 s");
    expect(screen.getByText("Roles, page 2")).toBeInTheDocument();
  });
});

describe("ConsentSettings", () => {
  it("lets users stop the recording", async () => {
    let consent = true;
    const api = setup(<ConsentSettings />, {
      "GET /api/v1/me": () => ({ body: { ...ME_STUDENT, tracking_consent: consent } }),
      "PATCH /api/v1/me": () => {
        consent = false;
        return { body: { ...ME_STUDENT, tracking_consent: false } };
      },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Stop recording" }));
    expect(await screen.findByText("Recording is off.")).toBeInTheDocument();
    expect(api.calls.find((call) => call.method === "PATCH")?.body).toEqual({
      tracking_consent: false,
    });
  });
});
