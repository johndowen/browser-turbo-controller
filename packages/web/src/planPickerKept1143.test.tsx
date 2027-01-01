import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { dayLabel } from "./format.js";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { movePlanTo, planOnDate } from "./planning.js";

const noop = () => undefined;
const open = async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setFtp(200);
  return library;
};
const yes = async () => true;

it("1143-S4 a saved Workout planned signed out can be planned, moved and removed", async () => {
  const library = await open();
  const saved = { kind: "saved", name: "Hour", text: "-60m 60%" } as const;
  await planOnDate(library, "2030-01-10", saved, yes);
  expect(library.plans.map((p) => p.date)).toEqual(["2030-01-10"]);
  await movePlanTo(library, "2030-01-10", "2030-01-11", yes);
  expect(library.plans.map((p) => p.date)).toEqual(["2030-01-11"]);
  await library.removePlan("2030-01-11");
  expect(library.plans).toEqual([]);
});

it("1143-S5 Plan ahead starts collapsed and lists weeks latest first", async () => {
  const library = await open();
  const props = { library, onChange: noop, today: "2030-01-06" };
  expect(renderToStaticMarkup(<PlanningCalendar {...props} />)).not.toContain(
    "plan-week",
  );
  const html = renderToStaticMarkup(
    <PlanningCalendar {...props} initialOpen />,
  );
  expect(html.indexOf("Plan a Workout on")).toBeGreaterThan(0);
  expect(html.indexOf("Jan 20")).toBeLessThan(html.indexOf("Jan 7"));
});

it("1143-S6 a Planned Workout shows its card on the Calendar", async () => {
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
  expect(html).toContain("Remove");
});

it("1143-S7 the Workouts screen still lists Starter Workouts as cards", async () => {
  const { WorkoutsScreen } = await import("./WorkoutsScreen.js");
  const library = await open();
  const html = renderToStaticMarkup(
    <WorkoutsScreen
      library={library}
      ftp={200}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
    />,
  );
  expect(html).toContain("wk-grid");
  expect(html).toContain("Search Workouts by name");
});

it("2427-S1 Plan a Workout opens only its picker and no Plan ahead list", async () => {
  const library = await open();
  await library.planWorkout("2030-01-20", "Steady", "-60m 100%");
  const props = { library, onChange: noop, today: "2030-01-06" };
  expect(renderToStaticMarkup(<PlanningCalendar {...props} />)).toBe(
    '<section class="plan-calendar" aria-label="Plan a Workout" hidden=""></section>',
  );
  const html = renderToStaticMarkup(
    <PlanningCalendar {...props} initialPickDate="2030-01-08" />,
  );
  expect(html).toContain('aria-label="Choose a Workout"');
  expect(html).toContain(`Plan ${dayLabel("2030-01-08")}`);
  expect(html).toContain('type="date"');
  for (const gone of [
    "Plan ahead",
    "plan-calendar__toggle",
    "plan-week",
    "plan-day",
    "Steady",
  ])
    expect(html).not.toContain(gone);
});
