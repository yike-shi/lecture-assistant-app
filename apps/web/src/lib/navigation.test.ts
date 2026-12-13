import { afterEach, describe, expect, it, vi } from "vitest";

import { NAV_ITEMS, navForRoles } from "./navigation";

const keysFor = (...roles: Parameters<typeof navForRoles>[0]) =>
  navForRoles(roles).map((item) => item.key);

describe("without the study features", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("leaves My activity out for everyone", async () => {
    vi.stubEnv("NEXT_PUBLIC_STUDY_FEATURES", "");
    vi.resetModules();
    const { navForRoles: hidden } = await import("./navigation");
    const keys = (role: "student" | "admin") => hidden([role]).map((item) => item.key);
    expect(keys("student")).toEqual(["home", "myCourses", "settings"]);
    expect(keys("admin")).not.toContain("myActivity");
    expect(keys("admin")).toContain("behaviour");
  });
});

describe("navForRoles", () => {
  it("shows nothing without roles", () => {
    expect(keysFor()).toEqual([]);
  });

  it("matches the student sidebar from the blueprint", () => {
    expect(keysFor("student")).toEqual(["home", "myCourses", "myActivity", "settings"]);
  });

  it("matches the teacher sidebar from the blueprint", () => {
    expect(keysFor("teacher")).toEqual(["home", "myCourses", "recorder", "settings"]);
  });

  it("gives admins everything", () => {
    expect(keysFor("admin")).toHaveLength(NAV_ITEMS.length);
    expect(keysFor("admin")).toContain("users");
  });

  it("merges several roles without duplicates", () => {
    const keys = keysFor("student", "teacher");
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(expect.arrayContaining(["myActivity", "recorder"]));
    expect(keys).not.toContain("users");
  });
});
