import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CalendarExplainer,
  CalendarLegend,
  EmptyCalendar,
} from "./calendarGuide.js";

const noop = () => undefined;

describe("Calendar guide", () => {
  it("has a single-sentence explainer", () => {
    const text = renderToStaticMarkup(<CalendarExplainer />).replace(
      /<[^>]+>/g,
      "",
    );
    expect(text.match(/[.!?]/g)).toHaveLength(1);
  });

  it("legend covers Ride cards, plan cards, Not ridden and Projected, collapsed", () => {
    const html = renderToStaticMarkup(<CalendarLegend />);
    for (const t of ["Ride card", "Plan card", "Not ridden", "Projected"])
      expect(html).toContain(t);
    expect(html).not.toContain("<details open");
  });

  it("empty state offers one primary Ride and one secondary Plan action", () => {
    const html = renderToStaticMarkup(
      <EmptyCalendar onRide={noop} onPlan={noop} />,
    );
    expect(html).toContain("Ride a Workout");
    expect(html).toContain("Plan a Workout");
    expect(html.match(/btn--primary/g)).toHaveLength(1);
  });
});
