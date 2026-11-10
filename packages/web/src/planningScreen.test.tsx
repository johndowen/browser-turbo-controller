import { Library, memoryLibraryStore, STARTER_WORKOUTS } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";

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
        library={await open()}
        onChange={noop}
        today="2030-01-09"
      />,
    );
    expect(html).toContain('aria-label="Plan a Workout on');
    expect(html.match(/class="plan-add"/g)).toHaveLength(28 - 2);
  });

  it("offers Browse and My Library after tapping a day", async () => {
    const html = renderToStaticMarkup(
      <PlanningCalendar
        library={await open()}
        onChange={noop}
        today="2030-01-09"
        initialPickDate="2030-01-10"
      />,
    );
    expect(html).toContain(">Browse<");
    expect(html).toContain(">My Library<");
    expect(html).toContain(STARTER_WORKOUTS[0]?.name);
  });

  it("shows a Planned Workout card with name, duration, Load, Move and Remove", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    const html = renderToStaticMarkup(
      <PlanningCalendar library={library} onChange={noop} today="2030-01-09" />,
    );
    expect(html).toContain("Steady");
    expect(html).toContain("1h00m");
    expect(html).toMatch(/Load \d+/);
    expect(html).toContain("Move to");
    expect(html).toContain(">Remove<");
  });
});

describe("Plan on Workout detail", () => {
  it("shows Plan for a Starter Workout and a date picker when opened", async () => {
    const view = {
      kind: "detail",
      source: "starter",
      id: STARTER_WORKOUTS[0]!.id,
    } as const;
    const render = (planning: boolean) =>
      renderToStaticMarkup(
        <WorkoutsScreen
          library={undefined as never}
          ftp={200}
          initialView={view}
          initialPlanning={planning}
          today="2030-01-09"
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
        library={library}
        onChange={noop}
        today="2030-01-12"
        rides={rides}
      />,
    );

  it("shows the percent achieved instead of the plan, including above 100%", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    const planned = library.plans[0]?.load ?? 0;
    const html = render(library, [ride(10, planned * 1.5)]);
    expect(html).toContain("150% of plan");
    expect(html).not.toContain(">Steady<");
  });

  it("shows a never-ridden past plan as Not ridden, muted", async () => {
    const library = await open();
    await library.planWorkout("2030-01-10", "Steady", "-60m 100%");
    const html = render(library, []);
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
          library={library}
          onChange={noop}
          today="2030-01-09"
          onRide={onRide}
        />,
      );
    expect(render(noop)).toContain('aria-label="Ride Steady"');
    expect(render()).not.toContain('aria-label="Ride Steady"');
  });
});
