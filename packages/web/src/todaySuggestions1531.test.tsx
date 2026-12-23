import {
  Library,
  memoryLibraryStore,
  type RideSummary,
  type SeasonPlan,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TodaySuggestions } from "./TodaySuggestions.js";

const today = "2030-01-16";
const ride = (offset: number): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id: `r${offset}`,
  name: offset === -2 ? "Tempo" : "Ride",
  startedAt: new Date(2030, 0, 16 + offset, 8).getTime(),
  durationSeconds: 3600,
  load: 80,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const heldRides = Array.from({ length: 28 }, (_, i) => ride(-(i + 1)));
const steadyForm = { fitness: 80, fatigue: 80, asOf: "2029-12-18" };

afterEach(() => vi.unstubAllGlobals());

describe("1531 held Planned Workout", () => {
  const held =
    "Tempo, planned for today. Not suggested: you rode Tempo in the last 3 days";
  const heldMarkup = async (withWorkouts: boolean) => {
    const store = new Map<string, string>([
      [
        "turbo.ftpGoal",
        JSON.stringify({
          outline: [
            {
              week: 1,
              start: "2030-01-14",
              targetLoad: 500,
              emphasis: "build",
              retest: false,
              z4plusShare: 0.05,
            },
          ],
        }),
      ],
    ]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    const library = await Library.open(memoryLibraryStore(), () =>
      Math.random().toString(),
    );
    await library.setFtp(250);
    if (withWorkouts) {
      await library.create("Steady 90", "-90m 70%");
      await library.create("Spin", "-40m 55%");
    }
    await library.planWorkout(today, "Tempo", "-75m 85%");
    return renderToStaticMarkup(
      <TodaySuggestions
        today={today}
        rides={heldRides}
        library={library}
        startingForm={steadyForm}
        onRide={undefined}
      />,
    );
  };

  it("1531-S1 the held line follows the suggestions", async () => {
    const html = await heldMarkup(true);
    expect(html).toContain("Steady 90");
    expect(html).toContain("Spin");
    expect(html.match(/<p class="today-suggestions-held">/g)).toHaveLength(1);
    expect(html).toContain(`<p class="today-suggestions-held">${held}</p>`);
    expect(html.indexOf("</ul>")).toBeLessThan(
      html.indexOf("today-suggestions-held"),
    );
  });

  it("1531-S2 with no Workouts the section holds only the heading and the line", async () => {
    const html = await heldMarkup(false);
    expect(html).toBe(
      `<section class="today-suggestions" aria-label="Suggestions for today"><h2>Suggested for today</h2><p class="today-suggestions-held">${held}</p></section>`,
    );
  });
});

describe("1565 season plan phase", () => {
  const sprints = `-10m 55%\n${"-2m 135%\n-1m 50%\n".repeat(7)}-2m 135%\n-1m 50%\n-10m 50%`;
  const render = async (seasonPlan: SeasonPlan | null) => {
    vi.stubGlobal("localStorage", {
      getItem: (k: string) =>
        k === "turbo.ftpGoal"
          ? JSON.stringify({
              outline: [
                {
                  week: 1,
                  start: "2030-01-14",
                  targetLoad: 500,
                  emphasis: "build",
                  retest: false,
                  z4plusShare: 0.05,
                },
              ],
            })
          : null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    const library = await Library.open(memoryLibraryStore(), () =>
      Math.random().toString(),
    );
    await library.setFtp(250);
    await library.create("Steady 90", "-90m 70%");
    await library.create("Spin", "-40m 55%");
    await library.planWorkout(today, "Sprints", sprints);
    return renderToStaticMarkup(
      <TodaySuggestions
        today={today}
        rides={heldRides}
        library={library}
        startingForm={steadyForm}
        seasonPlan={seasonPlan}
        onRide={undefined}
      />,
    );
  };

  it("1565-S3 the base phase holds top-end work", async () => {
    const html = await render({
      holdFitness: null,
      goals: [
        {
          kind: "base",
          name: "Winter miles",
          start: "2030-01-01",
          end: "2030-02-28",
        },
      ],
    });
    expect(html).toContain(
      '<p class="today-suggestions-held">Sprints, planned for today. Not suggested: top-end work waits for the build</p>',
    );
    expect(await render(null)).not.toContain(
      "top-end work waits for the build",
    );
  });
});

describe("1571 peak phase", () => {
  const sprints = `-10m 55%\n${"-2m 135%\n-1m 50%\n".repeat(7)}-2m 135%\n-1m 50%\n-10m 50%`;
  const render = async (seasonPlan: SeasonPlan | null) => {
    vi.stubGlobal("localStorage", {
      getItem: (k: string) =>
        k === "turbo.ftpGoal"
          ? JSON.stringify({
              outline: [
                {
                  week: 1,
                  start: "2030-01-14",
                  targetLoad: 500,
                  emphasis: "build",
                  retest: false,
                  z4plusShare: 0.05,
                },
              ],
            })
          : null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    const library = await Library.open(memoryLibraryStore(), () =>
      Math.random().toString(),
    );
    await library.setFtp(250);
    await library.create("Steady 90", "-90m 70%");
    await library.create("Spin", "-40m 55%");
    await library.planWorkout(today, "Sprints", sprints);
    return renderToStaticMarkup(
      <TodaySuggestions
        today={today}
        rides={heldRides}
        library={library}
        startingForm={steadyForm}
        seasonPlan={seasonPlan}
        onRide={undefined}
      />,
    );
  };

  it("1571-S4 the peak phase shows fresh rides and holds heavy planned work", async () => {
    const html = await render({
      holdFitness: null,
      goals: [{ kind: "peak", name: "Summer peak", date: "2030-01-20" }],
    });
    expect(html).toContain("<span>Peak: keeping fresh for Summer peak</span>");
    expect(html).toContain(
      '<p class="today-suggestions-held">Sprints, planned for today. Not suggested: too much load before Summer peak</p>',
    );
  });
});

describe("1682 hold phase", () => {
  const sprints = `-10m 55%\n${"-2m 135%\n-1m 50%\n".repeat(7)}-2m 135%\n-1m 50%\n-10m 50%`;
  const render = async (seasonPlan: SeasonPlan | null) => {
    vi.stubGlobal("localStorage", {
      getItem: (k: string) =>
        k === "turbo.ftpGoal"
          ? JSON.stringify({
              outline: [
                {
                  week: 1,
                  start: "2030-01-14",
                  targetLoad: 500,
                  emphasis: "build",
                  retest: false,
                  z4plusShare: 0.05,
                },
              ],
            })
          : null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    const library = await Library.open(memoryLibraryStore(), () =>
      Math.random().toString(),
    );
    await library.setFtp(250);
    await library.create("Steady 90", "-90m 70%");
    await library.create("Spin", "-40m 55%");
    await library.planWorkout(today, "Sprints", sprints);
    return renderToStaticMarkup(
      <TodaySuggestions
        today={today}
        rides={heldRides}
        library={library}
        startingForm={steadyForm}
        seasonPlan={seasonPlan}
        onRide={undefined}
      />,
    );
  };

  it("1682-S3 the hold phase names the Fitness to hold", async () => {
    expect(await render({ holdFitness: 50, goals: [] })).toContain(
      "Hold: about 50 a day keeps your Fitness near 50",
    );
    expect(await render({ holdFitness: null, goals: [] })).not.toContain(
      "Hold: about",
    );
  });
});

describe("1802 weakest area in Build", () => {
  it("1802-S3 the Build phase puts the weakest area's Workout first", async () => {
    const library = await Library.open(memoryLibraryStore(), () =>
      Math.random().toString(),
    );
    await library.setFtp(250);
    await library.create("Steady 90", "-90m 70%");
    await library.create(
      "Threshold 4x8",
      "-10m 55%\n-8m 98%\n-4m 50%\n-8m 98%\n-4m 50%\n-8m 98%\n-4m 50%\n-8m 98%\n-5m 50%",
    );
    const html = renderToStaticMarkup(
      <TodaySuggestions
        today={today}
        rides={heldRides}
        library={library}
        startingForm={steadyForm}
        seasonPlan={{
          holdFitness: null,
          goals: [{ kind: "peak", name: "Summer peak", date: "2030-03-13" }],
        }}
        weakZone="Z4"
        onRide={undefined}
      />,
    );
    expect(html).toContain(
      "<b>Threshold 4x8</b> <span>Load 72</span><span>Build: Your weakest area, Z4 Threshold</span>",
    );
    expect(html.indexOf("Threshold 4x8")).toBeLessThan(
      html.indexOf("Steady 90"),
    );
    expect(html).toContain(
      "<span>Build: Close to your usual load of 80 for a ride like this</span>",
    );
  });
  it("1802-S4 the Calendar passes the weakest zone to the suggestions", async () => {
    const { readFileSync } = await import("node:fs");
    const acc = readFileSync(
      new URL("./AccountCalendar.tsx", import.meta.url),
      "utf8",
    );
    const cal = readFileSync(
      new URL("./CalendarView.tsx", import.meta.url),
      "utf8",
    );
    expect(acc).toContain("useWeaknessForWorkouts({");
    expect(acc).toContain("weakZone={weakest?.profile.weakest?.zoneId}");
    expect(cal).toContain("weakZone={weakZone}");
  });
});

describe("1815 phase named in the markup", () => {
  const render = async (seasonPlan: SeasonPlan | null) => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    const library = await Library.open(memoryLibraryStore(), () =>
      Math.random().toString(),
    );
    await library.setFtp(250);
    await library.create("Steady 90", "-90m 70%");
    await library.create("Spin", "-40m 55%");
    return renderToStaticMarkup(
      <TodaySuggestions
        today={today}
        rides={heldRides}
        library={library}
        startingForm={steadyForm}
        seasonPlan={seasonPlan}
        onRide={undefined}
      />,
    );
  };
  const close = "Close to your usual load of 80 for a ride like this";
  it("1815-S4 the Race season reason shows on Today's suggestions", async () => {
    const html = await render({
      holdFitness: null,
      goals: [
        {
          kind: "raceSeason",
          name: "Cross season",
          start: "2030-01-01",
          end: "2030-02-28",
        },
      ],
    });
    expect(html).toContain(
      `<b>Steady 90</b> <span>Load 73</span><span>Race season: ${close}</span>`,
    );
    expect(html).toContain(
      `<b>Spin</b> <span>Load 20</span><span>Race season: ${close}</span>`,
    );
    const none = await render(null);
    expect(none).toContain(
      `<b>Steady 90</b> <span>Load 73</span><span>${close}</span>`,
    );
    expect(none).not.toContain("Race season");
  });
});
