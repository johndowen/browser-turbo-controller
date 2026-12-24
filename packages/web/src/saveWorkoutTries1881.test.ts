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

it("1881-S1 a 200 saves with one PUT", async () => {
  expect(await run([r(200)])).toEqual({
    result: "ok",
    puts: 1,
    waits: [],
  });
});

it("1881-S2 a 503 rejects once with the plain message; a 400 stops at once", async () => {
  expect(await run([r(503)])).toEqual({
    result: "Could not save the Workout.",
    puts: 1,
    waits: [],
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

it("1899-S1 a 200 deletes with one DELETE", async () => {
  expect(await runDelete([r(200)])).toEqual({
    result: "ok",
    calls: [one],
    waits: [],
  });
});

it("1899-S2 a 503 rejects once with the plain message; a 400 stops at once", async () => {
  expect(await runDelete([r(503)])).toEqual({
    result: "Could not delete the Workout.",
    calls: [one],
    waits: [],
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

const flush = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

it("1940-S1 a save fails at once after one PUT, on a 503 and on a thrown fetch", async () => {
  for (const make of [
    () => r(503),
    () => {
      throw new TypeError("Failed to fetch");
    },
  ]) {
    let puts = 0;
    const fetcher: typeof fetch = async () => {
      puts++;
      return make();
    };
    let outcome = "pending";
    saveWorkoutOptions(new QueryClient(), fetcher, "tok", () => 7)
      .mutationFn({ id: "w1", name: "Steady", text: "-60m 100%" })
      .then(
        () => (outcome = "ok"),
        (e: Error) => (outcome = e.message),
      );
    await flush();
    expect({ outcome, puts }).toEqual({
      outcome: "Could not save the Workout.",
      puts: 1,
    });
  }
});

it("1940-S2 a delete fails at once after one DELETE on a 503", async () => {
  const calls: { method: string; url: string; auth: string }[] = [];
  const fetcher: typeof fetch = async (u, init) => {
    calls.push({
      method: init?.method ?? "GET",
      url: String(u),
      auth: new Headers(init?.headers).get("Authorization") ?? "",
    });
    return r(503);
  };
  let outcome = "pending";
  deleteAccountWorkout(new QueryClient(), fetcher, "tok", "a1").then(
    () => (outcome = "ok"),
    (e: Error) => (outcome = e.message),
  );
  await flush();
  expect({ outcome, calls }).toEqual({
    outcome: "Could not delete the Workout.",
    calls: [one],
  });
});
