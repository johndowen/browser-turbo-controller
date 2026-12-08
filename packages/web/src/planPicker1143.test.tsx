import { Library, memoryLibraryStore, STARTER_WORKOUTS } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { accountPlanLibrary, type PlanChange } from "./accountPlans.js";
import { PlanningCalendar } from "./PlanningCalendar.js";
import type { planOnDate } from "./planning.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";

const { addToCalendar } = (await import("./WorkoutsScreen.js")) as {
  addToCalendar?: typeof planOnDate;
};

const noop = () => undefined;
const open = async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setFtp(200);
  await library.create("My Climb", "-10m 90%");
  return library;
};
const picker = (library: Library, query?: string) =>
  renderToStaticMarkup(
    <PlanningCalendar
      library={library}
      onChange={noop}
      today="2030-01-06"
      initialPickDate="2030-01-10"
      {...(query === undefined ? {} : { initialPickQuery: query })}
    />,
  );

it("1143-S1 a Workout planned from the Workouts screen goes to the account's Plans", async () => {
  const library = await open();
  const changes: PlanChange[] = [];
  const planLibrary = accountPlanLibrary(library, [], async (c) => {
    changes.push(c);
  });
  const html = renderToStaticMarkup(
    <WorkoutsScreen
      library={library}
      planLibrary={planLibrary}
      ftp={200}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
      initialPlanning
      initialView={{
        kind: "detail",
        source: "starter",
        id: STARTER_WORKOUTS[0]?.id ?? "",
      }}
      today="2030-01-10"
    />,
  );
  expect(html).toContain("Add to Calendar");
  expect(addToCalendar).toBeTypeOf("function");
  await addToCalendar?.(
    planLibrary,
    "2030-01-10",
    { kind: "starter", id: STARTER_WORKOUTS[0]?.id ?? "" },
    async () => true,
  );
  expect(changes).toHaveLength(1);
  expect(changes[0]?.kind === "put" && changes[0].plan.date).toBe("2030-01-10");
  expect(library.plans).toHaveLength(0);
});

it("1143-S2 the day picker shows Workout cards with All / Starter / Mine and a search box", async () => {
  const html = picker(await open());
  expect(html).toContain('class="card card--compact wk-workout');
  expect(html).toContain("wk-grid");
  expect(html).toContain(">Mine<");
  expect(html).toContain(">Starter<");
  expect(html).toContain('aria-label="Search Workouts by name"');
  expect(html).toContain("My Climb");
  expect(html).toContain("min");
  expect(html).not.toContain(">Browse<");
  expect(html).not.toContain("Workout Library");
});

it("1143-S3 with the search typed, only matching cards are shown", async () => {
  const first = STARTER_WORKOUTS[0]?.name ?? "";
  const html = picker(await open(), "my climb");
  expect(html).toContain("My Climb");
  expect(html).not.toContain(first);
});
