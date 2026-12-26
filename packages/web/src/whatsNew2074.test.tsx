import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  lastRideDay,
  WhatsNewDialog,
  whatsNewItems,
  whatsNewOpen,
} from "./WhatsNew.js";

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
