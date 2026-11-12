import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyCalendar } from "./calendarGuide.js";

const noop = () => undefined;

describe("Calendar guide", () => {
  it("empty state offers one primary Ride and one secondary Plan action", () => {
    const html = renderToStaticMarkup(
      <EmptyCalendar onRide={noop} onPlan={noop} />,
    );
    expect(html).toContain("Ride a Workout");
    expect(html).toContain("Plan a Workout");
    expect(html.match(/btn--primary/g)).toHaveLength(1);
  });
});
