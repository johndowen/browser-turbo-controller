import { readFileSync } from "node:fs";
import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";

const mod = await import("./accountPlans.js").catch(() => undefined);
const src = (f: string) =>
  readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
const count = (s: string, t: string) => s.split(t).length - 1;

const run = async (answer: Response) => {
  const waits: number[] = [];
  let deletes = 0;
  const fetcher: typeof fetch = async (_u, init) => {
    if (init?.method === "DELETE") deletes += 1;
    return answer.clone();
  };
  const save = mod?.savePlanOptions(
    new QueryClient(),
    fetcher,
    "tok",
    () => 7,
    async (ms: number) => {
      waits.push(ms);
    },
  );
  const result = await save
    ?.mutationFn({ kind: "remove", date: "2030-01-10" })
    .then(
      () => "resolved",
      (e: Error) => e.message,
    );
  return { result, deletes, waits };
};

it("1900-S1 the card passes a retry only for PLAN_NOT_SAVED", () => {
  const s = src("PlannedWorkoutCard.tsx");
  expect(s).toContain("PLAN_NOT_SAVED");
  expect(s).toContain(
    "outcome.message === PLAN_NOT_SAVED ? () => void move(to) : undefined",
  );
  expect(s).toContain(
    "message === PLAN_NOT_SAVED ? () => void remove() : undefined",
  );
  expect(s).toContain(
    "((message: string, retry?: () => void) => void) | undefined",
  );
});

it("1900-S2 the Calendar offers Try again", () => {
  const s = src("CalendarView.tsx");
  expect(s).toContain("PLAN_NOT_SAVED");
  expect(s).toContain(">Try again</Button>");
  expect(s).not.toContain("onFailed={setError}");
});

it("1900-S3 the Workouts screen offers Try again", () => {
  const s = src("WorkoutsScreen.tsx");
  expect(s).toContain("PLAN_NOT_SAVED");
  expect(s).toContain(">Try again</Button>");
});

it("1900-S4 the planning screen has one Try again and no plain onFailed", () => {
  const s = src("PlanningCalendar.tsx");
  expect(s).not.toContain("onFailed={setMessage}");
  expect(count(s, ">Try again</Button>")).toBe(1);
});

it("1900-S5 a remove is tried 3 times on 503 and once on 400", async () => {
  expect(await run(new Response(null, { status: 503 }))).toEqual({
    result: "Could not save the Planned Workout.",
    deletes: 3,
    waits: [5000, 10000],
  });
  expect(
    await run(
      new Response(JSON.stringify({ error: "Bad Plan." }), { status: 400 }),
    ),
  ).toEqual({ result: "Bad Plan.", deletes: 1, waits: [] });
});
