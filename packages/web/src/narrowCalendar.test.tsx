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

const today = "2030-01-12";
const library = await Library.open(memoryLibraryStore(), () => "id");
await library.setFtp(200);
await library.planWorkout("2030-01-13", "Sunday spin", "-30m 100%");

const ride = (name: string, day: number, hour: number): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id: name,
  name,
  startedAt: new Date(2030, 0, day, hour).getTime(),
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

const render = (rides: RideSummary[], narrow: boolean) =>
  renderToStaticMarkup(
    <CalendarView
      rideFiles={memoryRideFileStore()}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={narrow}
      today={today}
      initialRides={rides}
    />,
  );
const weekList = (html: string) => html.slice(html.indexOf("calendar-week"));
const names = ["Today", "Fri", "Thu", "Wed", "Tue", "Mon"];

it("992-S1 narrow Weeks view lists today's Ride first, then Friday back to Monday", () => {
  const rides = [
    ride("Mon", 7, 8),
    ride("Tue", 8, 8),
    ride("Wed", 9, 8),
    ride("Thu", 10, 8),
    ride("Fri", 11, 8),
    ride("Today", 12, 8),
  ];
  const html = weekList(render(rides, true));
  const at = names.map((n) => html.indexOf(`<b>${n}</b>`));
  expect(at.every((i) => i >= 0)).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
});

it("992-S1 wide Weeks view keeps Monday to Sunday", () => {
  const rides = [ride("Mon", 7, 8), ride("Fri", 11, 8)];
  const html = weekList(render(rides, false));
  expect(html.indexOf("<b>Mon</b>")).toBeLessThan(html.indexOf("<b>Fri</b>"));
});

it("992-S2 narrow Weeks view puts the evening Ride above the morning Ride", () => {
  const html = weekList(
    render([ride("Morning", 12, 7), ride("Evening", 12, 19)], true),
  );
  expect(html.indexOf("<b>Evening</b>")).toBeGreaterThan(-1);
  expect(html.indexOf("<b>Evening</b>")).toBeLessThan(
    html.indexOf("<b>Morning</b>"),
  );
});

it("992-S3 narrow week list starts at today, and Plan ahead holds the later Planned Workout", () => {
  const html = render([ride("Today", 12, 8)], true);
  const list = weekList(html);
  expect(list).toContain("<b>Today</b>");
  expect(list.indexOf(dayLabel(today))).toBeLessThan(
    list.indexOf("<b>Today</b>"),
  );
  expect(list).not.toContain(`Plan a Workout on ${dayLabel("2030-01-13")}`);
  expect(list).not.toContain("Sunday spin");
  expect(html).toMatch(/aria-expanded="false"/);
  const open = renderToStaticMarkup(
    <PlanningCalendar
      library={library}
      onChange={() => undefined}
      today={today}
      initialOpen
    />,
  );
  expect(open).toContain("Sunday spin");
});
