import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  lastRideDay,
  WhatsNewDialog,
  whatsNewItems,
  whatsNewOpen,
} from "./WhatsNew.js";
import { WHATS_NEW } from "./whatsNew.js";

const I = [
  { id: "c", date: "2026-12-20", kind: "fix", text: "C." },
  { id: "b", date: "2026-12-18", kind: "feature", text: "B." },
  { id: "a", date: "2026-12-10", kind: "feature", text: "A." },
] as const;

describe("2074 What's new", () => {
  it("2074-S1 items are those since the last Ride or after the one seen", () => {
    const ids = (seen: string | undefined, day: string | null) =>
      whatsNewItems({ items: I, seen, lastRideDay: day }).map((i) => i.id);
    expect([
      ids(undefined, "2026-12-15"),
      ids(undefined, "2026-12-18"),
      ids("b", "2026-12-01"),
      ids("c", "2026-12-01"),
      ids("gone", "2026-12-01"),
      ids(undefined, null),
    ]).toEqual([["b", "c"], ["b", "c"], ["c"], [], [], []]);
  });
  it("2074-S2 lastRideDay and whatsNewOpen", () => {
    const d = (date: string, load: number) => ({
      date,
      load,
      fitness: 1,
      fatigue: 1,
      form: 0,
    });
    expect([
      lastRideDay([
        d("2026-12-10", 50),
        d("2026-12-12", 0),
        d("2026-12-11", 20),
      ]),
      lastRideDay([]),
      lastRideDay(undefined),
    ]).toEqual(["2026-12-11", null, null]);
    const base = {
      account: {},
      signedIn: true,
      busy: false,
      answered: false,
      items: [I[1]],
    };
    expect([
      whatsNewOpen(base),
      whatsNewOpen({ ...base, account: undefined }),
      whatsNewOpen({ ...base, signedIn: false }),
      whatsNewOpen({ ...base, busy: true }),
      whatsNewOpen({ ...base, answered: true }),
      whatsNewOpen({ ...base, items: [] }),
    ]).toEqual([true, false, false, false, false, false]);
  });
  it("2074-S3 the dialog groups New and Fixed", () => {
    const both = renderToStaticMarkup(
      <WhatsNewDialog items={[I[1], I[0]]} onGotIt={() => undefined} />,
    );
    for (const s of [
      'role="dialog"',
      'aria-modal="true"',
      'aria-label="What&#x27;s new"',
      "<h2>What&#x27;s new</h2>",
      "<h3>New</h3>",
      "<li>B.</li>",
      "<h3>Fixed</h3>",
      "<li>C.</li>",
      ">Got it</button>",
    ])
      expect(both).toContain(s);
    expect(both.indexOf("<li>B.</li>")).toBeLessThan(
      both.indexOf("<li>C.</li>"),
    );
    const fixOnly = renderToStaticMarkup(
      <WhatsNewDialog items={[I[0]]} onGotIt={() => undefined} />,
    );
    expect(fixOnly).toContain("<h3>Fixed</h3>");
    expect(fixOnly).toContain("<li>C.</li>");
    expect(fixOnly).not.toContain("<h3>New</h3>");
  });
});

describe("2077 What's new lists everything", () => {
  it("2077-S2 the dialog lists every item, New before Fixed, and scrolls", () => {
    const html = renderToStaticMarkup(
      <WhatsNewDialog items={WHATS_NEW} onGotIt={() => undefined} />,
    );
    expect(html).toContain('class="dialog whats-new"');
    expect(html.match(/<li>/g)?.length).toBe(WHATS_NEW.length);
    expect(html.indexOf("<h3>New</h3>")).toBeLessThan(
      html.indexOf("<h3>Fixed</h3>"),
    );
    const css = readFileSync(
      new URL("./components.css", import.meta.url),
      "utf8",
    );
    const rule = /\.whats-new__list \{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(rule).toContain("overflow-y: auto;");
    expect(rule).toContain("overscroll-behavior: contain;");
  });
  it("2077-S4 the list still holds the What's new in Settings item", () => {
    expect(WHATS_NEW[1]).toEqual({
      id: "whats-new-in-settings",
      date: "2026-12-26",
      kind: "feature",
      text: "When you open the app, What's new shows what has changed since your last Ride, and Settings lists every change.",
    });
  });
  it("2094-S3 the dialog is a wide flex column whose list scrolls", () => {
    const html = renderToStaticMarkup(
      <WhatsNewDialog items={[I[1], I[0]]} onGotIt={() => undefined} />,
    );
    expect(html).toContain('class="dialog whats-new"');
    expect(html).toContain(
      '<h2>What&#x27;s new</h2><div class="whats-new__list"><h3>New</h3>',
    );
    expect(html).toContain(
      '</ul></div><div class="whats-new__actions"><button type="button" class="btn btn--primary">Got it</button></div>',
    );
    expect(html).not.toContain("onboarding");
    const read = (f: string) =>
      readFileSync(new URL(f, import.meta.url), "utf8");
    const rule = (css: string, sel: string) =>
      new RegExp(`${sel} \\{[^}]*\\}`).exec(css)?.[0] ?? "";
    const box = rule(read("./components.css"), "\\.whats-new");
    for (const d of [
      "display: flex;",
      "flex-direction: column;",
      "width: min(100% - var(--space-4) * 2, 960px);",
      "max-width: none;",
      "max-height: calc(100dvh - var(--space-4) * 2);",
    ])
      expect(box).toContain(d);
    expect(rule(read("./components.css"), "\\.whats-new__list")).toContain(
      "min-height: 0;",
    );
    expect(rule(read("./forms.css"), "\\.onboarding")).toContain(
      "width: min(100% - var(--space-4) * 2, 480px);",
    );
  });
  it("2094-S4 the newest item says What's new fits the window", () => {
    expect(WHATS_NEW[0]).toEqual({
      id: "whats-new-fits-the-window",
      date: "2026-12-26",
      kind: "fix",
      text: "What's new now uses the width of a big screen, and its Got it button stays in view while the list scrolls.",
    });
    expect(WHATS_NEW.length).toBe(90);
  });
  it("2077-S6 each group is newest first and Got it saves the newest item", () => {
    const J = [
      { id: "c", date: "2026-12-20", kind: "fix", text: "C." },
      { id: "d", date: "2026-12-19", kind: "feature", text: "D." },
      { id: "b", date: "2026-12-18", kind: "feature", text: "B." },
      { id: "a", date: "2026-12-10", kind: "feature", text: "A." },
    ] as const;
    const ids = (seen: string | undefined) =>
      whatsNewItems({ items: J, seen, lastRideDay: "2026-12-01" }).map(
        (i) => i.id,
      );
    expect([ids(undefined), ids("a")]).toEqual([
      ["d", "b", "a", "c"],
      ["d", "b", "c"],
    ]);
    const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
    expect(app).toContain("const newest = WHATS_NEW[0];");
  });
});
