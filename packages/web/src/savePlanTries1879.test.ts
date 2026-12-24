import { readFileSync } from "node:fs";
import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";

const mod = await import("./accountPlans.js").catch(() => undefined);
const change = {
  kind: "put" as const,
  plan: { date: "2030-01-10", name: "Steady", text: "-60m 100%", load: null },
};
const run = async (answers: Response[]) => {
  const waits: number[] = [];
  let puts = 0;
  const fetcher: typeof fetch = async () => {
    const r = answers[Math.min(puts, answers.length - 1)];
    puts += 1;
    return r?.clone() ?? new Response(null, { status: 503 });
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
  const result = await save?.mutationFn(change).then(
    () => "resolved",
    (e: Error) => e.message,
  );
  return { result, puts, waits };
};
const status = (n: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status: n });

it("1879-S1 a save answered 503, 500, 200 resolves after 3 PUTs", async () => {
  const r = await run([status(503), status(500), status(200)]);
  expect(r).toEqual({ result: "resolved", puts: 3, waits: [5000, 10000] });
});

it("1879-S2 three failures reject with the message; a 400 is refused at once", async () => {
  expect(await run([status(503)])).toEqual({
    result: "Could not save the Planned Workout.",
    puts: 3,
    waits: [5000, 10000],
  });
  expect(await run([status(400, { error: "Bad Plan." })])).toEqual({
    result: "Bad Plan.",
    puts: 1,
    waits: [],
  });
});

it("1879-S3 the planning screen says Saving and offers Try again", () => {
  const src = readFileSync(
    new URL("./PlanningCalendar.tsx", import.meta.url),
    "utf8",
  );
  expect(src).toContain('setMessage("Saving…")');
  expect(src).toContain("PLAN_NOT_SAVED");
  expect(src).toContain(">Try again</Button>");
});
