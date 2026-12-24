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
  const save = mod?.savePlanOptions(new QueryClient(), fetcher, "tok", () => 7);
  const result = await save?.mutationFn(change).then(
    () => "resolved",
    (e: Error) => e.message,
  );
  return { result, puts, waits };
};
const status = (n: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status: n });

it("1879-S1 (changed by 1939-S1) a save answered 200 resolves after 1 PUT", async () => {
  const r = await run([status(200)]);
  expect(r).toEqual({ result: "resolved", puts: 1, waits: [] });
});

it("1879-S2 (changed by 1939-S1) a failure rejects once with the message; a 400 is refused at once", async () => {
  expect(await run([status(503)])).toEqual({
    result: "Could not save the Planned Workout.",
    puts: 1,
    waits: [],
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

const flush = async () => {
  for (let i = 0; i < 50; i += 1) await Promise.resolve();
};
const settle = (p: Promise<void> | undefined) => {
  const out: { message: string | null } = { message: null };
  void p?.catch((e: Error) => {
    out.message = e.message;
  });
  return out;
};
const putChange = {
  kind: "put" as const,
  plan: { date: "2030-01-10", name: "Steady", text: "-60m 100%", load: null },
};

it("1939-S1 a failed PUT is sent once, at once, by status or by a thrown fetch", async () => {
  let calls = 0;
  const bad: typeof fetch = async () => {
    calls += 1;
    return new Response(null, { status: 503 });
  };
  const a = settle(
    mod
      ?.savePlanOptions(new QueryClient(), bad, "tok", () => 7)
      .mutationFn(putChange),
  );
  await flush();
  expect(a.message).toBe("Could not save the Planned Workout.");
  expect(calls).toBe(1);
  calls = 0;
  const thrown: typeof fetch = async () => {
    calls += 1;
    throw new TypeError("Failed to fetch");
  };
  const b = settle(
    mod
      ?.savePlanOptions(new QueryClient(), thrown, "tok", () => 7)
      .mutationFn(putChange),
  );
  await flush();
  expect(b.message).toBe("Could not save the Planned Workout.");
  expect(calls).toBe(1);
});
