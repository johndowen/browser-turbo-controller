import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { FitnessView } from "./FitnessView.js";
import { SettingsScreen } from "./SettingsScreen.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const today = "2030-01-12";
const ride = (day: number, month = 0): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id: `r${month}-${day}`,
  name: "Steady",
  startedAt: new Date(2030, month, day, 8).getTime(),
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");

const library = await Library.open(memoryLibraryStore(), () => "id");
await library.setFtp(200);
await library.planWorkout("2030-01-02", "Past plan", "-60m 100%");
const calendar = (rides?: RideSummary[]) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      today={today}
      narrow={false}
      initialRides={rides}
    />,
  );
const withRides = calendar([ride(8), ride(10), ride(2)]);

const settingsWith = async (connected: boolean) => {
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  if (connected) await lib.setIntervalsCredentials("i123", "key-abc");
  return renderToStaticMarkup(
    <SettingsScreen
      library={lib}
      commands={rideCommandsFrom(memoryRideFileStore())}
      connectionsOpen
      onChange={() => undefined}
      onBack={() => undefined}
      onRunSetup={() => undefined}
      onDataChanged={() => undefined}
    />,
  );
};

it("1006-S2 the Calendar has no Sync from intervals.icu; Settings Connections offers it with the same period choices", async () => {
  expect(withRides).not.toContain("Sync from intervals.icu");
  const connected = await settingsWith(true);
  expect(connected).toContain("Sync from intervals.icu");
  for (const label of ["6 weeks", "This season", "Since start"])
    expect(connected).toContain(label);
});

it("1006-S3 the period choice is one compact control, not wrapping radio buttons", async () => {
  const html = await settingsWith(true);
  const group = html.match(/<div[^>]*aria-label="Date range"[^>]*>.*?<\/div>/);
  expect(group).not.toBeNull();
  expect(group?.[0]).toContain("filter-bar");
  expect(group?.[0]).not.toContain('type="radio"');
});

it("1006-S5 while Rides are loading the Calendar and Fitness show a loading state, not an empty history", () => {
  const loading = text(calendar(undefined));
  expect(loading).toContain("Loading");
  expect(loading).not.toContain("start of your history");
  const fitness = text(
    renderToStaticMarkup(
      <FitnessView
        library={library}
        waiting={waitingRidesFrom(memoryRideFileStore())}
        refreshKey={0}
        startingForm={null}
        onStartRide={() => undefined}
      />,
    ),
  );
  expect(fitness).toContain("Loading");
  expect(fitness).not.toContain("No Fitness history yet");
});

const comingPlans = [
  { date: "2030-01-15", name: "Next", text: "-30m 60%", load: 30 },
  { date: "2030-02-06", name: "Later", text: "-30m 60%", load: 30 },
];
const comingCalendar = (narrow: boolean, plans = comingPlans) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      today={today}
      narrow={narrow}
      initialRides={[ride(8)]}
      accountRange={{ rides: [ride(8)], plans }}
    />,
  );

it("2406-S2 coming weeks draw latest first above this week, and today's card sits between", () => {
  const html = comingCalendar(false);
  const starts = [...html.matchAll(/data-week-start="([^"]+)"/g)].map(
    (m) => m[1],
  );
  expect(starts.slice(0, 5)).toEqual([
    "2030-02-04",
    "2030-01-28",
    "2030-01-21",
    "2030-01-14",
    "2030-01-07",
  ]);
  const before = html.slice(0, html.indexOf('data-week-start="2030-01-07"'));
  expect(before.match(/class="calendar-week-total"/g)).toHaveLength(4);
  expect(html.indexOf("Later")).toBeLessThan(html.indexOf("Next"));
  const phone = comingCalendar(true, [
    ...comingPlans,
    { date: "2030-01-12", name: "Today", text: "-30m 60%", load: 30 },
  ]);
  const card = phone.indexOf('data-date="2030-01-12"');
  expect(card).toBeGreaterThan(phone.indexOf('data-week-start="2030-01-14"'));
  expect(card).toBeGreaterThan(phone.indexOf('data-week-start="2030-01-07"'));
  expect(phone).not.toContain("today-workout");
});
