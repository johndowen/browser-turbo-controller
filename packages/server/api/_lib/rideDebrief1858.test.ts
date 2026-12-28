import assert from "node:assert/strict";
import { test } from "node:test";
import { type Analysis, rideFacts, STARTER_WORKOUTS } from "@turbo/core";
import type { Auth } from "./auth.js";

const mod = await import("./rideDebrief.js").catch(() => undefined);

const auth: Auth = {
  verify: async (t) => (t === "t" ? { userId: "user_1" } : null),
};
const bare: unknown = {
  laps: [],
  ridden: null,
  planned: null,
  chart: { time: [], power: [], heartRate: [], target: [] },
};
const isAnalysis = (v: unknown): v is Analysis =>
  typeof v === "object" && v !== null && "laps" in v;
if (!isAnalysis(bare)) throw new Error("fixture");
const facts = rideFacts({
  analysis: bare,
  durability: null,
  newBests: [],
  day: null,
  weakness: null,
});
const record = (deleted: boolean) => ({
  id: "r1",
  startedAt: 0,
  durationSeconds: 60,
  load: null,
  source: "app",
  name: "x",
  version: 1,
  deleted,
  pointer: "p",
});

const setup = (
  over: {
    on?: boolean;
    deleted?: boolean;
    write?: "ok" | "throw" | "none";
    writer?: () => unknown;
  } = {},
) => {
  const calls: unknown[] = [];
  const mode = over.write ?? "ok";
  const deps: Parameters<NonNullable<typeof mod>["handleRideDebrief"]>[1] = {
    auth,
    rides: {
      getRecord: async (_u: string, id: string) =>
        id === "r1" ? record(over.deleted ?? false) : null,
    },
    settings: {
      allSettings: async () =>
        (over.on ?? true)
          ? { rideDebrief: { value: true, at: 1 } }
          : { rideDebrief: { value: false, at: 1 } },
    },
    db: mod?.memoryRideDebriefDb() ?? {
      get: async () => null,
      claim: async () => true,
      finish: async () => {},
    },
    write:
      mode === "none"
        ? undefined
        : async (f: unknown) => {
            calls.push(f);
            if (over.writer) return over.writer();
            if (mode === "throw") throw new Error("down");
            return {
              summary: "Steady.",
              bests: "No new bests.",
              built: "Easy miles.",
              takeaway: "Rest tomorrow.",
            };
          },
  };
  const post = async (
    body: unknown = { rideId: "r1", facts },
    bearer = "Bearer t",
  ) =>
    mod
      ? mod.handleRideDebrief(
          { method: "POST", authorization: bearer || undefined, body },
          deps,
        )
      : { status: 0, body: undefined };
  return { calls, post };
};

test("1858-S1 a debrief is written once and then kept", async () => {
  const { calls, post } = setup();
  for (let i = 0; i < 2; i++) {
    const r = await post();
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, {
      debrief: {
        summary: "Steady.",
        bests: "No new bests.",
        built: "Easy miles.",
        takeaway: "Rest tomorrow.",
      },
    });
  }
  assert.deepEqual(calls, [facts]);
});

test("1858-S2 a failing write is tried 3 times and then never again", async () => {
  const { calls, post } = setup({ write: "throw" });
  for (let i = 0; i < 4; i++) {
    const r = await post();
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { debrief: null });
  }
  assert.equal(calls.length, 3);
});

test("1858-S3 refusals ask the model nothing", async () => {
  const off = setup({ on: false });
  assert.equal((await off.post()).status, 403);
  const other = setup();
  assert.equal((await other.post({ rideId: "r9", facts })).status, 404);
  const extra = setup();
  assert.equal(
    (
      await extra.post({
        rideId: "r1",
        facts: { ...facts, name: "Morning ride" },
      })
    ).status,
    400,
  );
  const none = setup({ write: "none" });
  assert.equal((await none.post()).status, 503);
  const anon = setup();
  assert.equal((await anon.post(undefined, "")).status, 401);
  const gone = setup({ deleted: true });
  assert.equal((await gone.post()).status, 404);
  for (const s of [off, other, extra, anon, gone])
    assert.equal(s.calls.length, 0);
});

const zoneList = (n: number, seconds: Record<number, number>) =>
  ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"].slice(0, n).map((zone, i) => ({
    zone,
    name: [
      "Active recovery",
      "Endurance",
      "Tempo",
      "Threshold",
      "VO2max",
      "Anaerobic",
      "Neuromuscular",
    ][i],
    seconds: seconds[i] ?? 0,
    percent: seconds[i] ?? 0,
  }));
const s1Facts = {
  rideTimeSeconds: 100,
  averagePowerWatts: 135,
  averageHeartRateBpm: 150,
  load: 2,
  powerZones: zoneList(7, { 1: 70, 2: 30 }),
  heartRateZones: zoneList(5, { 1: 100 }),
  bests: [
    { duration: "5 seconds", watts: 170, newBest: false },
    { duration: "1 minute", watts: 145, newBest: true },
  ],
  rideType: "tempo",
  built: ["aerobic endurance", "muscular endurance"],
  zone2Watts: { from: 112, to: 150 },
};

test("2139-S3 the named facts are accepted and a changed shape is refused", async () => {
  for (const sent of [s1Facts, {}]) {
    const good = setup();
    assert.equal((await good.post({ rideId: "r1", facts: sent })).status, 200);
    assert.deepEqual(good.calls, [sent]);
  }
  for (const bad of [
    { name: "Morning ride" },
    { load: null },
    { rideType: "sprint" },
    { powerZones: [{ ...s1Facts.powerZones[0], name: "Sam" }] },
    { bests: [{ ...s1Facts.bests[0], rideId: "r1" }] },
    { built: ["Sam"] },
  ]) {
    const s = setup();
    assert.equal(
      (await s.post({ rideId: "r1", facts: { ...s1Facts, ...bad } })).status,
      400,
    );
    assert.equal(s.calls.length, 0);
  }
});

const keep = (answer: unknown) =>
  mod?.keepValidDebrief?.(answer, new Set(["mine"]));
const S0 = STARTER_WORKOUTS[0]?.id ?? "";

test("1860-S1 a sound answer keeps known ids and rideable text", () => {
  assert.deepEqual(
    keep({
      summary: " Steady ride. ",
      takeaway: "Rest tomorrow.",
      suggestedWorkoutIds: [S0, "mine", "nope"],
      newWorkoutText: "-10m 60%",
    }),
    {
      summary: "Steady ride.",
      takeaway: "Rest tomorrow.",
      suggestedWorkoutIds: [S0, "mine"],
      newWorkoutText: "-10m 60%",
    },
  );
});

test("1860-S2 unsound parts are dropped or the answer is refused", () => {
  const base = {
    summary: " Steady ride. ",
    takeaway: "Rest tomorrow.",
    suggestedWorkoutIds: [S0, "mine", "nope"],
  };
  assert.deepEqual(keep({ ...base, newWorkoutText: "not a workout" }), {
    summary: "Steady ride.",
    takeaway: "Rest tomorrow.",
    suggestedWorkoutIds: [S0, "mine"],
  });
  assert.equal(
    mod ? keep({ summary: "  ", takeaway: "Rest." }) : undefined,
    null,
  );
  assert.equal(
    mod ? keep({ summary: "a".repeat(601), takeaway: "Rest." }) : undefined,
    null,
  );
  assert.equal(
    mod ? keep({ summary: "Ok.", takeaway: "a".repeat(301) }) : undefined,
    null,
  );
  assert.equal(mod ? keep("Steady.") : undefined, null);
  assert.ok(
    !("newWorkoutText" in (keep({ ...base, newWorkoutText: "x" }) ?? {})),
  );
});

test("1860-S3 the handler stores only the sound debrief", async () => {
  const run = async (answer: Record<string, unknown>) => {
    const db = mod?.memoryRideDebriefDb();
    if (!mod || !db) return { r: undefined, stored: undefined };
    const r = await mod.handleRideDebrief(
      {
        method: "POST",
        authorization: "Bearer t",
        body: { rideId: "r1", facts },
      },
      {
        auth,
        rides: { getRecord: async () => record(false) },
        settings: {
          allSettings: async () => ({ rideDebrief: { value: true, at: 1 } }),
        },
        db,
        workouts: {
          list: async () => [{ id: "w1", name: "W", text: "-10m 60%", at: 1 }],
        },
        write: async () => answer,
      },
    );
    return { r, stored: await db.get("user_1", "r1") };
  };
  const bad = await run({ summary: "", takeaway: "x" });
  assert.deepEqual(bad.r, { status: 200, body: { debrief: null } });
  assert.deepEqual(bad.stored, { debrief: null, attempts: 1 });
  const good = await run({
    summary: "Good.",
    takeaway: "Easy day.",
    suggestedWorkoutIds: ["w1", "zz"],
  });
  assert.deepEqual(good.r?.body, {
    debrief: {
      summary: "Good.",
      takeaway: "Easy day.",
      suggestedWorkoutIds: ["w1"],
    },
  });
});

test("2119-S1 outdoor and older Rides get their debrief, once per Ride", async () => {
  const written: unknown[] = [];
  const starts: Record<string, number> = {
    "outdoor:abc": 1_000_000_100_000,
    old1: 0,
  };
  const deps = mod && {
    auth,
    rides: {
      getRecord: async (_u: string, id: string) =>
        id in starts
          ? { ...record(false), id, startedAt: starts[id] ?? 0 }
          : null,
    },
    settings: {
      allSettings: async () => ({
        rideDebrief: { value: true, at: 1_000_000_000_000 },
      }),
    },
    db: mod.memoryRideDebriefDb(),
    write: async (f: unknown) => {
      written.push(f);
      return {
        summary: "Steady.",
        bests: "No new bests.",
        built: "Easy miles.",
        takeaway: "Rest tomorrow.",
      };
    },
  };
  const answers: unknown[] = [];
  for (const rideId of ["outdoor:abc", "outdoor:abc", "old1", "old1"])
    answers.push(
      mod && deps
        ? await mod.handleRideDebrief(
            {
              method: "POST",
              authorization: "Bearer t",
              body: { rideId, facts },
            },
            deps,
          )
        : { status: 0 },
    );
  const ok = {
    status: 200,
    body: {
      debrief: {
        summary: "Steady.",
        bests: "No new bests.",
        built: "Easy miles.",
        takeaway: "Rest tomorrow.",
      },
    },
  };
  assert.deepEqual(answers, [ok, ok, ok, ok]);
  assert.deepEqual(written, [facts, facts]);
});

test("2141-S3 cadence facts are accepted and a wrong shape is refused", async () => {
  const cadenceFacts = {
    ...s1Facts,
    averageCadenceRpm: 83,
    bests: [
      { duration: "5 seconds", watts: 170, newBest: false, cadenceRpm: 90 },
      { duration: "1 minute", watts: 145, newBest: true, cadenceRpm: 85 },
    ],
  };
  const good = setup();
  assert.equal(
    (await good.post({ rideId: "r1", facts: cadenceFacts })).status,
    200,
  );
  assert.deepEqual(good.calls, [cadenceFacts]);
  for (const bad of [
    { ...cadenceFacts, averageCadenceRpm: "83" },
    {
      ...cadenceFacts,
      bests: [{ ...cadenceFacts.bests[0], cadenceRpm: null }],
    },
  ]) {
    const s = setup();
    assert.equal((await s.post({ rideId: "r1", facts: bad })).status, 400);
    assert.equal(s.calls.length, 0);
  }
});

test("2131-S5 the Ride's page is sent the kept debrief, Steady. and Rest tomorrow.", async () => {
  const { post } = setup();
  const r = await post();
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    debrief: {
      summary: "Steady.",
      bests: "No new bests.",
      built: "Easy miles.",
      takeaway: "Rest tomorrow.",
    },
  });
});

test("2157-S3 a failed debrief logs one line naming why and nothing of the Ride", async (t) => {
  const log = t.mock.method(console, "log", () => {});
  const cases: [() => unknown, string][] = [
    [
      () => {
        if (!mod) assert.fail("rideDebrief is missing");
        throw new mod.DebriefFailure("refused", "number");
      },
      '{"debriefFailed":{"reason":"refused","check":"number"}}',
    ],
    [
      () => {
        throw new Error("boom 151 W");
      },
      '{"debriefFailed":{"reason":"error"}}',
    ],
    [
      () => ({ summary: "", takeaway: "x" }),
      '{"debriefFailed":{"reason":"refused","check":"shape"}}',
    ],
  ];
  for (const [writer, line] of cases) {
    log.mock.resetCalls();
    const r = await setup({ writer }).post();
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { debrief: null });
    assert.deepEqual(
      log.mock.calls.map((c) => c.arguments),
      [[line]],
    );
  }
});
