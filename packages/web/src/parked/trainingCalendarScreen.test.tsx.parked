import {
  Library,
  memoryLibraryStore,
  type RideSummary,
  trainingCalendar,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { WeekPlanSummary } from "./planStatus.js";

const today = "2030-01-12";
const ride = (day: number, load: number): RideSummary => ({
  outdoor: false,
  loadSource: "power",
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

describe("screens show what the Training Calendar module returns", () => {
  it("shows the weekly plan summary and the percent achieved from the module", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    await library.setFtp(200);
    await library.planWorkout("2030-01-14", "Steady", "-60m 100%");
    await library.planWorkout("2030-01-17", "Later", "-30m 100%");
    const rides = [ride(14, (library.plans[0]?.load ?? 0) * 0.5)];
    const tc = trainingCalendar({
      rides,
      plans: library.plans,
      today,
      horizonWeeks: 3,
    });
    const html = renderToStaticMarkup(
      <PlanningCalendar
        library={library}
        onChange={() => undefined}
        today={today}
        rides={rides}
        initialOpen
      />,
    );
    const week = tc.horizon[0]?.projection;
    expect(week).toBeTruthy();
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain(
      `Planned Load ${Math.round(week?.plannedLoad ?? 0)}`,
    );
    expect(text).toContain(`Ridden Load ${Math.round(week?.riddenLoad ?? 0)}`);
    expect(text).toContain(`Fitness ${week?.projected?.fitness.toFixed(1)}`);
    expect(text).toContain("50% of plan");
    expect(tc.horizon[0]?.days[0]?.percent).toBeCloseTo(50);
  });

  it("labels a week Projected from the module's flag", () => {
    const week = {
      weekStart: "2030-01-07",
      plannedLoad: 10,
      riddenLoad: 5,
      projected: { fitness: 1, fatigue: 2, form: -1 },
    };
    const render = (projected: boolean) =>
      renderToStaticMarkup(
        <WeekPlanSummary week={week} projected={projected} />,
      );
    expect(render(true)).toContain("Projected");
    expect(render(false)).not.toContain("Projected");
  });
});

describe("Plan ahead is collapsible", () => {
  const render = async (props: { initialOpen?: boolean } = {}) =>
    renderToStaticMarkup(
      <PlanningCalendar
        library={await Library.open(memoryLibraryStore(), () => "id")}
        onChange={() => undefined}
        today={today}
        {...props}
      />,
    );

  it("starts collapsed, still named Plan ahead, with no days shown", async () => {
    const html = await render();
    expect(html).toMatch(/aria-expanded="false"[^>]*>.*Plan ahead/);
    expect(html).not.toContain("plan-day");
  });

  it("shows the days with their Plan buttons when open", async () => {
    const html = await render({ initialOpen: true });
    expect(html).toMatch(/aria-expanded="true"/);
    expect(html).toContain("Plan a Workout on");
  });
});
