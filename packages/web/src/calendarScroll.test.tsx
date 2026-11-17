import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  atStartOfHistory,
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
});
