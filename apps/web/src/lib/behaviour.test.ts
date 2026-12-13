import { describe, expect, it } from "vitest";

import { clickProperties, clickTarget, createActiveTimer, IDLE_MS, sitePage } from "./behaviour";

describe("sitePage", () => {
  it.each([
    ["/", "home"],
    ["/notes/0000-1", "note"],
    ["/courses", "courses"],
    ["/courses/1/analytics", "course"],
    ["/lectures/1", "lecture"],
    ["/lectures/1/flashcards", "study"],
    ["/admin/users", "admin"],
    ["/l/secret-token", "other"],
  ])("%s is %s", (path, page) => {
    expect(sitePage(path)).toBe(page);
  });
});

describe("clicks", () => {
  function render(html: string): HTMLElement {
    document.body.innerHTML = html;
    return document.querySelector<HTMLElement>("#hit")!;
  }

  it.each([
    ['<button data-track="sign-out"><b id="hit">Sign out</b></button>', "sign-out"],
    ['<button id="hit">Remove Sam Student</button>', "button"],
    ['<a href="/notes/1"><span id="hit">Logic</span></a>', "link.note"],
    ['<a id="hit" href="https://example.org/x">x</a>', "link.external"],
    ['<input id="hit" value="secret" />', "field"],
    ['<li data-note="n" data-note-page="2"><img id="hit" alt="" /></li>', "page"],
    ['<p id="hit">text</p>', "background"],
  ])("%s is %s", (html, target) => {
    expect(clickTarget(render(html))).toBe(target);
  });

  it("keeps the note page and the position, never the text", () => {
    const hit = render('<li data-note="n1" data-note-page="2"><p id="hit">Sam</p></li>');
    let properties: unknown;
    document.addEventListener(
      "click",
      (event) => {
        properties = clickProperties(event, "/notes/n1");
      },
      { once: true },
    );
    hit.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        clientX: window.innerWidth / 4,
        clientY: window.innerHeight,
      }),
    );
    expect(properties).toEqual({
      page: "note",
      target: "page",
      x: 25,
      y: 100,
      note: "n1",
      note_page: 2,
    });
  });
});

describe("createActiveTimer", () => {
  function setup() {
    let time = 0;
    const timer = createActiveTimer(() => time, true);
    return { timer, pass: (seconds: number) => (time += seconds * 1000) };
  }

  it("counts while the tab is visible and keeps fractions", () => {
    const { timer, pass } = setup();
    pass(10.6);
    expect(timer.take()).toBe(10);
    pass(0.5);
    expect(timer.take()).toBe(1);
  });

  it("does not count a hidden tab", () => {
    const { timer, pass } = setup();
    pass(5);
    timer.setVisible(false);
    pass(500);
    timer.setVisible(true);
    pass(3);
    expect(timer.take()).toBe(8);
  });

  it("stops when the user has been idle and resumes with them", () => {
    const { timer, pass } = setup();
    pass(IDLE_MS / 1000 + 600);
    expect(timer.take()).toBe(IDLE_MS / 1000);
    pass(600);
    expect(timer.take()).toBe(0);
    timer.activity();
    pass(7);
    expect(timer.take()).toBe(7);
  });

  it("counts long reading when there is some activity in between", () => {
    const { timer, pass } = setup();
    for (let i = 0; i < 10; i += 1) {
      pass(60);
      timer.activity();
    }
    expect(timer.take()).toBe(600);
  });
});
