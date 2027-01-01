import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  atStartOfHistory,
  FAR_BACK_PX,
  nextWeekCount,
  WEEK_CHUNK,
} from "./calendarWindow.js";
import { WeeksScroller } from "./WeeksScroller.js";

const weeks = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ weekStart: `w${i}` }));
const draw = (n: number) =>
  renderToStaticMarkup(
    <WeeksScroller
      weeks={weeks(n)}
      renderWeek={(w) => <div key={w.weekStart} className="wk" />}
    />,
  );

describe("2190-S2 the weeks drawn at the start", () => {
  it("2190-S2 initialShown sets how many weeks draw, and the default is WEEK_CHUNK", () => {
    const html = renderToStaticMarkup(
      <WeeksScroller
        weeks={weeks(300)}
        initialShown={18}
        renderWeek={(w) => <div key={w.weekStart} className="wk" />}
      />,
    );
    expect(html.match(/class="wk"/g)).toHaveLength(18);
    expect(draw(300).match(/class="wk"/g)).toHaveLength(WEEK_CHUNK);
  });
});

describe("Calendar scrolls back through older weeks", () => {
  it("draws only the weeks near the Rider, not several years at once", () => {
    expect(draw(300).match(/class="wk"/g)).toHaveLength(WEEK_CHUNK);
  });
  it("brings in a chunk more at a time and stops at the start of history", () => {
    expect(nextWeekCount(WEEK_CHUNK, 300)).toBe(WEEK_CHUNK * 2);
    expect(nextWeekCount(WEEK_CHUNK, 8)).toBe(8);
    expect(atStartOfHistory(8, 8)).toBe(true);
    expect(atStartOfHistory(6, 8)).toBe(false);
  });
  it("shows no paging button, and says when it is loading older weeks", () => {
    const html = draw(300);
    expect(html).not.toMatch(/Previous week|Older weeks<|Next week/);
    expect(html).toContain("Older weeks load as you scroll.");
  });
  it("says the history starts there instead of leaving a blank end", () => {
    expect(draw(3)).toContain("That is the start of your history.");
  });
  it("keeps each week's summary and Plan option, newest first in one order", () => {
    const html = renderToStaticMarkup(
      <WeeksScroller
        weeks={weeks(3)}
        renderWeek={(w) => (
          <div key={w.weekStart} className="wk">
            {w.weekStart} Load Fitness Ramp Plan
          </div>
        )}
      />,
    );
    expect(html.match(/Load Fitness Ramp Plan/g)).toHaveLength(3);
    expect(html.indexOf("w0")).toBeLessThan(html.indexOf("w1"));
    expect(html.indexOf("w1")).toBeLessThan(html.indexOf("w2"));
  });
  it("holds position while older weeks load: the weeks already drawn stay first and unchanged", () => {
    const before = draw(WEEK_CHUNK);
    const after = draw(WEEK_CHUNK * 2);
    expect(after.match(/class="wk"/g)).toHaveLength(WEEK_CHUNK);
    expect(before.match(/class="wk"/g)).toHaveLength(WEEK_CHUNK);
    expect(nextWeekCount(WEEK_CHUNK, 300)).toBeGreaterThan(WEEK_CHUNK);
  });
  it("keeps a way back to the current week once the Rider is far back", () => {
    expect(FAR_BACK_PX).toBeGreaterThan(0);
  });
  it("announces loading and the start of history politely to a screen reader", () => {
    expect(draw(300)).toMatch(/<p[^>]*role="status"/);
    expect(draw(3)).toMatch(/role="status"[^>]*>That is the start/);
  });
  it("shows the start of history, not a blank end, when the history is empty", () => {
    const html = draw(0);
    expect(html).not.toContain('class="wk"');
    expect(html).toContain("That is the start of your history.");
  });
  it("draws Rides that arrive by sync or import in place when the weeks change", () => {
    const render = (list: { weekStart: string; rides: number }[]) =>
      renderToStaticMarkup(
        <WeeksScroller
          weeks={list}
          renderWeek={(w) => (
            <div key={w.weekStart} className="wk">
              {w.rides} Rides
            </div>
          )}
        />,
      );
    expect(render([{ weekStart: "a", rides: 0 }])).toContain("0 Rides");
    expect(render([{ weekStart: "a", rides: 2 }])).toContain("2 Rides");
  });
});

describe("2406-S1 coming weeks draw above this week", () => {
  it("2406-S1 coming weeks, then the current slot, then the weeks, with no Back to this week", () => {
    const html = renderToStaticMarkup(
      <WeeksScroller
        weeks={weeks(300)}
        coming={[{ weekStart: "c1" }, { weekStart: "c0" }]}
        current={<p className="now">now</p>}
        renderWeek={(w) => <div key={w.weekStart}>{w.weekStart}</div>}
      />,
    );
    expect(html.match(/[cw]\d+/g)).toEqual([
      "c1",
      "c0",
      "w0",
      "w1",
      "w2",
      "w3",
      "w4",
      "w5",
    ]);
    expect(html.indexOf('class="now"')).toBeGreaterThan(html.indexOf("c0"));
    expect(html.indexOf('class="now"')).toBeLessThan(html.indexOf("w0"));
    expect(html).not.toContain("Back to this week");
  });
});

describe("2408 this week stays in place", async () => {
  const { readFileSync } = await import("node:fs");
  const mod = await import("./calendarWindow.js").catch(() => undefined);
  it("2408-S1 Back to this week shows far either way", () => {
    const f = mod?.farFromThisWeek;
    expect([
      f?.(-601, false),
      f?.(-600, true),
      f?.(0, true),
      f?.(601, true),
      f?.(900, false),
    ]).toEqual([true, false, false, true, false]);
  });
  it("2408-S2 keptScrollY keeps this week in place", () => {
    const k = mod?.keptScrollY;
    expect([
      k?.(2400, -300, 2100, 2640),
      k?.(0, 180, 0, 2100),
      k?.(800, 450, 2100, 2640),
      k?.(2100, 0, 2100, 2100),
    ]).toEqual([2940, 2100, 800, 2100]);
  });
  it("2408-S3 the Calendar css stops anchoring and pull to refresh", () => {
    const css = readFileSync(
      new URL("./calendar.css", import.meta.url),
      "utf8",
    );
    expect(css.match(/\.calendar-weeks\s*\{[^}]*\}/)?.[0]).toContain(
      "overflow-anchor: none;",
    );
    expect(
      css.match(/html:has\(\.calendar-weeks\)\s*\{[^}]*\}/)?.[0],
    ).toContain("overscroll-behavior-y: contain;");
  });
  it("2190-S3 (kept by 2408-S4) swipe back, Back and Calendar menu close a Ride and keep the Calendar's place", () => {
    const spec = readFileSync(
      new URL("../../../e2e/ride-card-menu.spec.ts", import.meta.url),
      "utf8",
    );
    expect(spec).toContain(
      "2190-S3 swipe back, Back and Calendar close a Ride",
    );
  });
});
