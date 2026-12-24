import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";
import { deleteAccountWorkout, saveWorkoutOptions } from "./accountWorkouts.js";

const run = async (answers: Response[]) => {
  const puts: string[] = [];
  const waits: number[] = [];
  const fetcher: typeof fetch = async (_u, init) => {
    puts.push(init?.method ?? "GET");
    return answers[Math.min(puts.length, answers.length) - 1] ?? r(500);
  };
  const options = saveWorkoutOptions(
    new QueryClient(),
    fetcher,
    "tok",
    () => 7,
    async (ms) => {
      waits.push(ms);
    },
  );
  const result = await options
    .mutationFn({ id: "w1", name: "Steady", text: "-60m 100%" })
    .then(
      () => "ok",
      (e: Error) => e.message,
    );
  return { result, puts: puts.length, waits };
};
const r = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status });
const src = (f: string) => readFileSync(join(__dirname, f), "utf8");

it("1881-S1 503, 503, 200 saves on the third try after waits of 5000 and 10000", async () => {
  expect(await run([r(503), r(500), r(200)])).toEqual({
    result: "ok",
    puts: 3,
    waits: [5000, 10000],
  });
});

it("1881-S2 three 503s reject with the plain message; a 400 stops at once", async () => {
  expect(await run([r(503)])).toEqual({
    result: "Could not save the Workout.",
    puts: 3,
    waits: [5000, 10000],
  });
  expect(await run([r(400, { error: "Bad Workout." })])).toEqual({
    result: "Bad Workout.",
    puts: 1,
    waits: [],
  });
});

it("1881-S3 the library shows Saving, the message and Try again; the account passes the result on", () => {
  const lib = src("WorkoutLibrary.tsx");
  expect(lib).toContain('setNotice("Saving…")');
  expect(lib).toContain("WORKOUT_NOT_SAVED");
  expect(lib).toContain(">Try again</Button>");
  expect(src("AccountWorkouts.tsx")).toContain("save.mutateAsync(w)");
});

it("1881-S4 core has no workoutSync", () => {
  const core = join(__dirname, "../../core/src");
  expect(existsSync(join(core, "workoutSync.ts"))).toBe(false);
  expect(readFileSync(join(core, "index.ts"), "utf8")).not.toContain(
    "./workoutSync.js",
  );
});

const runDelete = async (answers: Response[]) => {
  const calls: { method: string; url: string; auth: string }[] = [];
  const waits: number[] = [];
  const fetcher: typeof fetch = async (u, init) => {
    calls.push({
      method: init?.method ?? "GET",
      url: String(u),
      auth: new Headers(init?.headers).get("Authorization") ?? "",
    });
    return answers[Math.min(calls.length, answers.length) - 1] ?? r(500);
  };
  const result = await deleteAccountWorkout(
    new QueryClient(),
    fetcher,
    "tok",
    "a1",
    async (ms) => {
      waits.push(ms);
    },
  ).then(
    () => "ok",
    (e: Error) => e.message,
  );
  return { result, calls, waits };
};
const one = {
  method: "DELETE",
  url: "/api/records-workouts?id=a1",
  auth: "Bearer tok",
};

it("1899-S1 503, 500, 200 deletes on the third try after waits of 5000 and 10000", async () => {
  expect(await runDelete([r(503), r(500), r(200)])).toEqual({
    result: "ok",
    calls: [one, one, one],
    waits: [5000, 10000],
  });
});

it("1899-S2 three 503s reject with the plain message; a 400 stops at once", async () => {
  expect(await runDelete([r(503)])).toEqual({
    result: "Could not delete the Workout.",
    calls: [one, one, one],
    waits: [5000, 10000],
  });
  expect(await runDelete([r(400, { error: "Not yours." })])).toEqual({
    result: "Not yours.",
    calls: [one],
    waits: [],
  });
});

it("1899-S3 the library names WORKOUT_NOT_DELETED and deleteRetry", () => {
  const lib = src("WorkoutLibrary.tsx");
  expect(lib).toContain("WORKOUT_NOT_DELETED");
  expect(lib).toContain("deleteRetry");
});
