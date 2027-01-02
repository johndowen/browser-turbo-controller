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

describe("1571 peak phase", () => {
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
  });
});

describe("1682 hold phase", () => {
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
