import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Auth } from "./auth.js";

const dbMod = await import("./db.js").catch(() => undefined);
const rangeMod = await import("./calendarRange.js").catch(() => undefined);

const sqlOf =
  (pg: PGlite) =>
  async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };

const createdWithOf = (rows: readonly unknown[] | undefined) =>
  (rows ?? []).map((r) =>
    typeof r === "object" && r !== null && "createdWith" in r
      ? r.createdWith
      : undefined,
  );

test("2369-S1 a stored day or Workout says who made it until the Rider changes it", async () => {
  const sql = sqlOf(new PGlite());
  const ai = dbMod?.neonAiPlansDb?.("postgres://none", sql);
  const plans = dbMod?.neonPlanRecordsDb?.("postgres://none", sql);
  const mk = (date: string, madeBy: string, madeByName: string) => ({
    date,
    name: "Easy",
    text: "-1h 60%",
    load: 40,
    at: 2,
    planName: "Block",
    madeBy,
    madeByName,
  });
  await ai?.addMade("u1", [
    mk("2027-01-05", "c1", "Claude"),
    mk("2027-01-06", "c2", ""),
  ]);
  const row = (date: string, name: string) => ({
    date,
    name,
    text: "-1h 60%",
    load: null,
    at: 3,
  });
  await plans?.put("u1", row("2027-01-07", "Mine"));
  await plans?.put("u1", row("2027-01-05", "Edited"));
  const listed = [...((await plans?.list("u1")) ?? [])].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  assert.deepEqual(createdWithOf(listed), [null, "", null]);

  const wsql = sqlOf(new PGlite());
  const aiW = dbMod?.neonAiWorkoutsDb?.("postgres://none", wsql);
  const ws = dbMod?.neonWorkoutRecordsDb?.("postgres://none", wsql);
  await aiW?.add("u1", {
    id: "w2",
    name: "Tempo",
    text: "-20m 85%",
    at: 2,
    madeBy: "c1",
    madeByName: "Claude",
  });
  await ws?.put("u1", { id: "w1", name: "Mine", text: "-1h 60%", at: 3 });
  const workouts = [...((await ws?.list("u1")) ?? [])].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  assert.deepEqual(createdWithOf(workouts), [null, "Claude"]);
  assert.deepEqual(
    await dbMod
      ?.neonWorkoutRecordsDb?.("postgres://none", sqlOf(new PGlite()))
      .list("u1"),
    [],
  );
  assert.deepEqual(
    await dbMod
      ?.neonPlanRecordsDb?.("postgres://none", sqlOf(new PGlite()))
      .list("u1"),
    [],
  );
});

test("2369-S5 the Calendar range server answer carries createdWith", async () => {
  const auth: Auth = { verify: async () => ({ userId: "u1" }) };
  const plan = (date: string, createdWith: string | null) => ({
    date,
    name: "Easy",
    text: "-1h 60%",
    load: 40,
    at: 1,
    createdWith,
  });
  const answer = await rangeMod?.handleCalendarRange(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { from: "2027-01-01", to: "2027-01-31", tz: "0" },
      now: Date.UTC(2027, 0, 4),
    },
    {
      auth,
      rides: {
        listRange: async () => [],
        listRecords: async () => [],
        getRecord: async () => null,
        putRecord: async () => undefined,
      },
      plans: {
        list: async () => [
          plan("2027-01-05", "Claude"),
          plan("2027-01-06", null),
        ],
        put: async () => undefined,
        remove: async () => undefined,
      },
    },
  );
  const body: unknown = answer?.body;
  const plans =
    typeof body === "object" && body !== null && "plans" in body
      ? (body.plans as unknown[])
      : [];
  assert.deepEqual(createdWithOf(plans), ["Claude", null]);
});
