import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  STARTER_WORKOUTS,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { movePlanTo, planOnDate } from "./planning.js";
import { present } from "./testing/present.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const noop = () => undefined;
const open = async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setFtp(200);
  return library;
};

describe("Calendar planning", () => {
  it("offers Plan on today and future days only", async () => {
    const html = renderToStaticMarkup(
      <PlanningCalendar
        initialOpen
        library={await open()}
        onChange={noop}
        today="2030-01-06"
      />,
    );
    expect(html).toContain('aria-label="Plan a Workout on');
    expect(html.match(/class="btn btn--compact plan-add"/g)).toHaveLength(21);
  });

  it("shows a Planned Workout card with name, duration, Load, Move and Remove", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    const html = renderToStaticMarkup(
      <PlanningCalendar
        library={library}
        onChange={noop}
        today="2030-01-06"
        initialOpen
      />,
    );
    expect(html).toContain("Steady");
    expect(html).toContain("1h00m");
    expect(html).toMatch(/Load \d+/);
    expect(html).toContain("Move to");
    expect(html).toContain(">Remove<");
  });
});

describe("Calendar with no FTP", () => {
  it("explains the missing Load on its cards and still shows the weekly summary", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    const html = renderToStaticMarkup(
      <PlanningCalendar
        initialOpen
        library={library}
        onChange={noop}
        today="2030-01-06"
      />,
    );
    expect(html).toContain("Load: set your FTP");
    expect(html).toContain("Planned Load");
    expect(html).not.toContain("NaN");
  });

  it("shows no FTP notice when FTP is set", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    const html = renderToStaticMarkup(
      <PlanningCalendar
        library={library}
        onChange={noop}
        today="2030-01-06"
        initialOpen
      />,
    );
    expect(html).not.toContain("Your FTP is not set");
  });
});

describe("Plan on Workout detail", () => {
  it("shows Plan for a Starter Workout and a date picker when opened", async () => {
    const view = {
      kind: "detail",
      source: "starter",
      id: present(STARTER_WORKOUTS[0], "a Starter Workout").id,
    } as const;
    const render = (planning: boolean) =>
      renderToStaticMarkup(
        <WorkoutsScreen
          library={undefined as never}
          ftp={200}
          initialView={view}
          initialPlanning={planning}
          today="2030-01-06"
          onChange={noop}
          onRide={noop}
          onOpenSettings={noop}
        />,
      );
    expect(render(false)).toContain(">Plan<");
    expect(render(false)).not.toContain('type="date"');
    expect(render(true)).toContain('type="date"');
    expect(render(true)).toContain("Add to Calendar");
  });
});

describe("Ride replaces its plan", () => {
  const ride = (day: number, load: number) => ({
    outdoor: false as const,
    loadSource: "power" as const,
    id: `r${day}`,
    name: "Other ride",
    startedAt: new Date(2030, 0, day, 8).getTime(),
    durationSeconds: 3600,
    load,
    plannedLoad: null,
    averagePower: 150,
    averageHeartRate: null,
    distanceMeters: null,
    powerGraph: [],
  });
  const render = (library: Library, rides: ReturnType<typeof ride>[]) =>
    renderToStaticMarkup(
      <PlanningCalendar
        initialOpen
        library={library}
        onChange={noop}
        today="2030-01-12"
        rides={rides}
      />,
    );

  it("shows the percent achieved instead of the plan, including above 100%", async () => {
    const library = await open();
    await library.planWorkout("2030-01-14", "Steady", "-60m 100%");
    const planned = library.plans[0]?.load ?? 0;
    const html = render(library, [ride(14, planned * 1.5)]);
    expect(html).toContain("150% of plan");
    expect(html).not.toContain(">Steady<");
  });

  it("shows a never-ridden past plan as Not ridden, muted", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    const html = renderToStaticMarkup(
      <CalendarView
        waiting={waitingRidesFrom(memoryRideFileStore())}
        commands={rideCommandsFrom(memoryRideFileStore())}
        library={library}
        refreshKey={0}
        startingForm={null}
        onOpenSettings={noop}
        onStartRide={noop}
        today="2030-01-12"
        initialRides={[ride(8, 10)]}
      />,
    );
    expect(html).toContain("Not ridden");
    expect(html).toContain("plan-not-ridden");
  });

  it("shows the plan again once the Ride is deleted", async () => {
    const library = await open();
    await library.planWorkout("2030-01-14", "Later", "-60m 100%");
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    expect(render(library, [ride(14, 50)])).toContain("% of plan");
    expect(render(library, [])).toContain("Later");
  });

  it("shows planned, ridden Load and Projected values for a week with future days", async () => {
    const library = await open();
    await library.planWorkout("2030-01-14", "Later", "-60m 100%");
    const html = render(library, [ride(10, 40)]);
    expect(html).toContain("Planned Load");
    expect(html).toContain("Ridden Load");
    expect(html).toContain("Projected");
    expect(html).toContain("Form");
  });
});

describe("Ride from a plan card", () => {
  it("offers Ride on a Planned Workout card only when riding is wired", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    const render = (onRide?: () => void) =>
      renderToStaticMarkup(
        <PlanningCalendar
          initialOpen
          library={library}
          onChange={noop}
          today="2030-01-06"
          onRide={onRide}
        />,
      );
    expect(render(noop)).not.toContain('aria-label="Ride Steady"');
    expect(render()).not.toContain('aria-label="Ride Steady"');
  });
});

describe("Planning, replacing, moving and removing on the Calendar", () => {
  const yes = async () => true;
  const label = (key: string) =>
    new Date(
      Number(key.slice(0, 4)),
      Number(key.slice(5, 7)) - 1,
      Number(key.slice(8)),
    ).toLocaleDateString(undefined, {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  const calendar = (library: Library) =>
    renderToStaticMarkup(
      <PlanningCalendar
        library={library}
        onChange={noop}
        today="2030-01-06"
        initialOpen
      />,
    );
  const cell = (html: string, key: string) =>
    html
      .split('<div class="plan-day')
      .find((c) => c.includes(`>${label(key)}</div>`)) ?? "";
  const starter = present(STARTER_WORKOUTS[0], "a Starter Workout");

  it("plans a Workout picked on a Calendar day onto that date", async () => {
    const library = await open();
    const created = await library.create("Mine", "-30m 90%");
    if (!created.ok) throw new Error("could not save");
    const mine = created.workout;
    const outcome = await planOnDate(
      library,
      "2030-01-11",
      { kind: "saved", name: mine.name, text: mine.text },
      yes,
    );
    expect(outcome.ok).toBe(true);
    const html = calendar(library);
    expect(cell(html, "2030-01-11")).toContain("Mine");
    expect(cell(html, "2030-01-12")).not.toContain("Mine");
  });

  it("plans from Workout detail on the chosen date, and the Calendar shows it", async () => {
    const library = await open();
    const outcome = await planOnDate(
      library,
      "2030-01-15",
      { kind: "starter", id: starter.id },
      yes,
    );
    expect(outcome.ok).toBe(true);
    expect(library.plans).toHaveLength(1);
    expect(library.plans[0]?.date).toBe("2030-01-15");
    expect(cell(calendar(library), "2030-01-15")).toContain(starter.name);
  });

  it("plans a Starter Workout without saving it to Workout Library", async () => {
    const library = await open();
    await planOnDate(
      library,
      "2030-01-10",
      { kind: "starter", id: starter.id },
      yes,
    );
    expect(library.workouts).toHaveLength(0);
    expect(cell(calendar(library), "2030-01-10")).toContain(starter.name);
  });

  it("asks before replacing an occupied day and keeps the plan if declined", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "First", "-60m 100%");
    const asked: string[] = [];
    const outcome = await planOnDate(
      library,
      "2030-01-10",
      { kind: "starter", id: starter.id },
      async (m) => {
        asked.push(m);
        return false;
      },
    );
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("First");
    expect(outcome).toMatchObject({ ok: false, cancelled: true });
    const kept = cell(calendar(library), "2030-01-10");
    expect(kept).toContain("First");
    expect(kept).not.toContain(starter.name);
    await planOnDate(
      library,
      "2030-01-10",
      { kind: "starter", id: starter.id },
      yes,
    );
    expect(cell(calendar(library), "2030-01-10")).toContain(starter.name);
  });

  it("moves a plan to another date", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    const outcome = await movePlanTo(library, "2030-01-10", "2030-01-13", yes);
    expect(outcome.ok).toBe(true);
    const html = calendar(library);
    expect(cell(html, "2030-01-10")).not.toContain("Steady");
    expect(cell(html, "2030-01-13")).toContain("Steady");
  });

  it("removes a plan, leaving the day free to plan again", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    await library.removePlan("2030-01-10");
    const day = cell(calendar(library), "2030-01-10");
    expect(day).not.toContain("Steady");
    expect(day).toContain("plan-add");
  });
});

it("2423-S2 the Calendar shows the FTP note once while a plan has no Load", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
  const note =
    '<p class="plan-muted" role="note">Your FTP is not set, so Planned Workouts have no Load and no percent achieved yet. Set your FTP in Settings to see them. <button type="button" class="btn">Set FTP in Settings</button></p>';
  const view = (narrow: boolean) =>
    renderToStaticMarkup(
      <CalendarView
        waiting={waitingRidesFrom(memoryRideFileStore())}
        commands={rideCommandsFrom(memoryRideFileStore())}
        library={library}
        refreshKey={0}
        startingForm={null}
        onOpenSettings={noop}
        onStartRide={noop}
        today="2030-01-06"
        initialRides={[]}
        narrow={narrow}
      />,
    );
  for (const narrow of [false, true])
    expect(view(narrow).split(note)).toHaveLength(2);
  const list = renderToStaticMarkup(
    <PlanningCalendar
      initialOpen
      library={library}
      onChange={noop}
      today="2030-01-06"
    />,
  );
  expect(list).not.toContain("Your FTP is not set");
  expect(list).toContain("Load: set your FTP");
  await library.setFtp(200);
  for (const narrow of [false, true]) {
    expect(view(narrow)).not.toContain("Your FTP is not set");
    expect(view(narrow)).not.toContain("Set FTP in Settings");
  }
});

it("2427-S2 the Calendar alone shows coming weeks, at either width", async () => {
  const library = await open();
  await library.planWorkout("2030-01-20", "Steady", "-60m 100%");
  const closed =
    '<section class="plan-calendar" aria-label="Plan a Workout" hidden=""></section>';
  for (const narrow of [false, true]) {
    const html = renderToStaticMarkup(
      <CalendarView
        waiting={waitingRidesFrom(memoryRideFileStore())}
        commands={rideCommandsFrom(memoryRideFileStore())}
        library={library}
        refreshKey={0}
        startingForm={null}
        onOpenSettings={noop}
        onStartRide={noop}
        today="2030-01-06"
        initialRides={[]}
        narrow={narrow}
      />,
    );
    expect(html.split(closed).length - 1).toBe(1);
    expect(html).not.toContain("Plan ahead");
    expect(html).not.toContain("plan-week");
    expect(html).toContain("Steady");
  }
});
