import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { canPlanDay } from "./planning.js";
import { RideHistory } from "./RideHistory.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const html = renderToStaticMarkup(
  <CalendarView
    waiting={waitingRidesFrom(memoryRideFileStore())}
    commands={rideCommandsFrom(memoryRideFileStore())}
    library={library}
    refreshKey={0}
    startingForm={null}
    onOpenSettings={() => undefined}
    onStartRide={() => undefined}
  />,
);

describe("Calendar screen", () => {
  it("has a Weeks / List toggle with Weeks showing first", () => {
    expect(html).toMatch(/aria-label="Calendar view"/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Weeks</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>List</);
  });

  it("renders the List view as the History section (Import FIT and sync load with the Rides)", () => {
    const list = renderToStaticMarkup(
      <RideHistory
        waiting={waitingRidesFrom(memoryRideFileStore())}
        commands={rideCommandsFrom(memoryRideFileStore())}
        library={library}
        refreshKey={0}
        onStartRide={() => undefined}
      />,
    );
    expect(list).toContain('class="history"');
  });
});

describe("Calendar redesign", () => {
  it("has Plan a Workout as a header icon, no This week box and no week paging buttons", () => {
    expect(html).toContain(">Plan a Workout</button>");
    expect(html).not.toContain('aria-label="Plan a Workout"');
    expect(html).not.toMatch(/btn--primary[^>]*>Plan a Workout</);
    expect(html).not.toContain('aria-label="This week"');
    expect(html).not.toContain("Previous week");
    expect(html).not.toContain("Next week");
  });
});

describe("Calendar Weeks view tidy-up", () => {
  it("has no explainer or legend disclosure, has no help button", () => {
    expect(html).not.toContain("What the cards and totals mean");
    expect(html).not.toContain("calendar-explainer");
    expect(html).not.toContain("Help for Calendar");
  });

  it("starts with Plan ahead collapsed", () => {
    expect(html).toMatch(/aria-expanded="false"[^>]*>.*Plan ahead/);
  });
});

describe("Plan buttons on the current week's remaining days", () => {
  const week = [
    "2026-11-09",
    "2026-11-10",
    "2026-11-11",
    "2026-11-12",
    "2026-11-13",
    "2026-11-14",
    "2026-11-15",
  ];
  const offered = (today: string, plans: string[] = []) =>
    week.filter((date) =>
      canPlanDay({ date, plan: plans.includes(date) ? {} : null }, today),
    );

  it("offers Plan from today to the end of the week, not on passed days", () => {
    expect(offered("2026-11-11")).toEqual(week.slice(2));
  });

  it("offers Plan on today alone when today is the last day", () => {
    expect(offered("2026-11-15")).toEqual(["2026-11-15"]);
  });

  it("offers no Plan on a day that already has a plan", () => {
    expect(offered("2026-11-11", ["2026-11-12"])).not.toContain("2026-11-12");
  });

  it("offers no Plan on a day with a completed ride, today included", () => {
    const day = (date: string, rides: unknown[]) => ({
      date,
      plan: null,
      rides,
    });
    expect(canPlanDay(day("2026-11-12", [{}]), "2026-11-12")).toBe(false);
    expect(canPlanDay(day("2026-11-13", [{}]), "2026-11-12")).toBe(false);
    expect(canPlanDay(day("2026-11-12", []), "2026-11-12")).toBe(true);
  });
});
