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

const planMod = await import("./planRecords.js").catch(() => undefined);

const seedBlock = async () => {
  const sql = sqlOf(new PGlite());
  const ai = dbMod?.neonAiPlansDb?.("postgres://none", sql);
  const plans = dbMod?.neonPlanRecordsDb?.("postgres://none", sql);
  const mk = (
    date: string,
    planName: string,
    madeBy: string,
    madeByName: string,
  ) => ({
    date,
    name: "Easy",
    text: "-1h 60%",
    load: 40,
    at: 2,
    planName,
    madeBy,
    madeByName,
  });
  await ai?.addMade("u1", [
    ...["05", "06", "07", "08", "11", "12"].map((d) =>
      mk(`2027-01-${d}`, "Block", "c1", "Claude"),
    ),
    mk("2027-01-09", "Other", "c1", "Claude"),
    mk("2027-01-10", "Block", "c2", ""),
  ]);
  const row = (date: string, name: string) => ({
    date,
    name,
    text: "-1h 60%",
    load: null,
    at: 3,
  });
  await plans?.put("u1", row("2027-01-07", "Edited"));
  await plans?.put("u1", row("2027-01-20", "Moved"));
  await plans?.remove("u1", "2027-01-08");
  return plans;
};

const sortedList = async (plans: Awaited<ReturnType<typeof seedBlock>>) =>
  [...((await plans?.list("u1")) ?? [])].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

test("2376-S1 a listed day carries its plan's name until the Rider changes it", async () => {
  const plans = await seedBlock();
  assert.deepEqual(
    (await sortedList(plans)).map((r) => r.planName),
    ["Block", "Block", null, "Other", "Block", "Block", "Block", null],
  );
  assert.deepEqual(
    await dbMod
      ?.neonPlanRecordsDb?.("postgres://none", sqlOf(new PGlite()))
      .list("u1"),
    [],
  );
});

test("2376-S2 the rest of a plan is counted and removed, keeping past, ridden, edited and moved days", async () => {
  const plans = await seedBlock();
  const at = (d: string) =>
    plans?.planRest("u1", d, "2027-01-06", ["2027-01-11"]);
  assert.deepEqual(await at("2027-01-06"), { name: "Block", days: 2 });
  assert.equal(await at("2027-01-07"), null);
  assert.equal(await at("2027-01-20"), null);
  assert.equal(await at("2027-01-30"), null);
  assert.equal(
    (
      await plans?.removePlanRest("u1", "2027-01-12", "2027-01-06", [
        "2027-01-11",
      ])
    )?.length,
    2,
  );
  const kept = [
    "2027-01-05",
    "2027-01-07",
    "2027-01-09",
    "2027-01-10",
    "2027-01-11",
    "2027-01-20",
  ];
  assert.deepEqual(
    (await sortedList(plans)).map((r) => r.date),
    kept,
  );
  assert.equal(
    (await plans?.removePlanRest("u1", "2027-01-07", "2027-01-06", []))?.length,
    0,
  );
  assert.deepEqual(
    (await sortedList(plans)).map((r) => r.date),
    kept,
  );
});

test("2376-S3 the plan route counts and removes the rest of a plan from today, skipping a ridden today", async () => {
  const calls: unknown[][] = [];
  const mkDb = () => ({
    list: async () => [],
    put: async () => undefined,
    remove: async () => undefined,
    planRest: async (
      ...a: unknown[]
    ): Promise<{ name: string; days: number } | null> => {
      calls.push(a);
      return { name: "Block", days: 2 };
    },
    removePlanRest: async (...a: unknown[]) => {
      calls.push(a);
      return ["2027-01-07", "2027-01-08"];
    },
  });
  const auth: Auth = { verify: async () => ({ userId: "u1" }) };
  const run = async (
    method: string,
    plan: string,
    listed: { startedAt: number; deleted: boolean }[],
    db: ReturnType<typeof mkDb> = mkDb(),
  ) =>
    planMod?.handlePlanRecords(
      {
        method,
        authorization: "Bearer a",
        query: { plan },
        body: undefined,
        now: Date.parse("2027-01-06T10:00:00.000Z"),
      },
      { auth, db, rides: { listRange: async () => listed } },
    );
  const ride = {
    startedAt: Date.parse("2027-01-06T07:00:00.000Z"),
    deleted: false,
  };
  assert.deepEqual(await run("GET", "2027-01-06", [ride]), {
    status: 200,
    body: { plan: { name: "Block", days: 2 } },
  });
  assert.deepEqual(await run("DELETE", "2027-01-06", [ride]), {
    status: 200,
    body: { ok: true, removed: 2 },
  });
  const want = ["u1", "2027-01-06", "2027-01-06", ["2027-01-06"]];
  assert.deepEqual(calls, [want, want]);
  calls.length = 0;
  await run("GET", "2027-01-06", []);
  await run("GET", "2027-01-06", [{ ...ride, deleted: true }]);
  assert.deepEqual(
    calls.map((c) => c[3]),
    [[], []],
  );
  const none = { ...mkDb(), planRest: async () => null };
  assert.deepEqual(await run("GET", "2027-01-06", [], none), {
    status: 404,
    body: { error: "No plan on that day." },
  });
  for (const m of ["GET", "DELETE"])
    assert.deepEqual(await run(m, "6 Jan", []), {
      status: 400,
      body: { error: "Bad Plan." },
    });
});

test("2376-S4 the Calendar range server answer carries planName", async () => {
  const auth: Auth = { verify: async () => ({ userId: "u1" }) };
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
          {
            date: "2027-01-05",
            name: "Easy",
            text: "-1h 60%",
            load: 40,
            at: 2,
            createdWith: "Claude",
            planName: "Block",
          },
          {
            date: "2027-01-06",
            name: "Mine",
            text: "-1h 60%",
            load: null,
            at: 2,
          },
        ],
        put: async () => undefined,
        remove: async () => undefined,
      },
    },
  );
  const body: unknown = answer?.body;
  const plans =
    typeof body === "object" && body !== null && "plans" in body
      ? body.plans
      : [];
  assert.deepEqual(
    (Array.isArray(plans) ? plans : []).map((p: unknown) =>
      typeof p === "object" && p !== null && "planName" in p
        ? p.planName
        : undefined,
    ),
    ["Block", null],
  );
});
