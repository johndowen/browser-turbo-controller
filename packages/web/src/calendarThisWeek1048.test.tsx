import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { dayLabel } from "./format.js";
import { PlanningCalendar } from "./PlanningCalendar.js";

const today = "2030-01-09";
const library = await Library.open(memoryLibraryStore(), () => "id");
await library.setFtp(200);
await library.planWorkout("2030-01-11", "Friday tempo", "-60m 100%");

const earlier: RideSummary = {
  outdoor: false,
  loadSource: "power",
  id: "earlier",
  name: "Earlier ride",
  startedAt: new Date(2030, 0, 7, 8).getTime(),
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};

const calendar = (narrow: boolean) =>
  renderToStaticMarkup(
    <CalendarView
      rideFiles={memoryRideFileStore()}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      onRidePlan={() => undefined}
      narrow={narrow}
      today={today}
      initialRides={[earlier]}
    />,
  );
const weekRow = (html: string) => html.slice(html.indexOf("calendar-week"));
const planAhead = () =>
  renderToStaticMarkup(
    <PlanningCalendar
      library={library}
      onChange={() => undefined}
      today={today}
      initialOpen
    />,
  );

it("1048-S1 this week's Planned Workout shows on this week's row, not in Plan ahead", () => {
  const row = weekRow(calendar(false));
  expect(row).toContain("Friday tempo");
  expect(row).toContain("1h00m");
  expect(row).toMatch(/Load \d+/);
  expect(row).toContain("Ride Friday tempo");
  expect(row).toContain("Move to");
  expect(row).toContain(">Remove<");
  expect(planAhead()).not.toContain("Friday tempo");
});

it("1048-S2 Plan ahead shows next week first, then the two weeks after it", () => {
  const html = planAhead();
  const days = ["2030-01-14", "2030-01-21", "2030-01-28"].map((d) =>
    html.indexOf(`>${dayLabel(d)}<`),
  );
  expect(days.every((i) => i >= 0)).toBe(true);
  expect(days).toEqual([...days].sort((a, b) => a - b));
  expect(html).not.toContain(`>${dayLabel("2030-01-07")}<`);
  expect(html).not.toContain(`>${dayLabel("2030-02-04")}<`);
});

it("1048-S3 narrow this week lists Friday with its card, and not the empty days after today", () => {
  const row = weekRow(calendar(true));
  expect(row).toContain(`>${dayLabel("2030-01-11")}<`);
  expect(row).toContain("Friday tempo");
  for (const d of ["2030-01-10", "2030-01-12", "2030-01-13"])
    expect(row).not.toContain(`>${dayLabel(d)}<`);
});

it("1048-S3 narrow Friday with a Planned Workout is not hidden as an empty day", () => {
  const row = weekRow(calendar(true));
  const friday = row.slice(0, row.indexOf(`>${dayLabel("2030-01-11")}<`));
  expect(friday.slice(friday.lastIndexOf("calendar-day"))).not.toContain(
    "calendar-day-empty",
  );
});
