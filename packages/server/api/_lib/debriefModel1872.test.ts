import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { type Analysis, type RideFacts, rideFacts } from "@turbo/core";
import type { Auth } from "./auth.js";
import { neonRideDebriefDb } from "./db.js";
import type { Sql } from "./neonRideFiles.js";

const model = await import("./debriefModel.js").catch(() => undefined);
const mod = await import("./rideDebrief.js");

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

const answer = (content: string, finish = "stop") => ({
  id: "c1",
  object: "chat.completion",
  created: 0,
  model: "@cf/zai-org/glm-4.7-flash",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content },
      finish_reason: finish,
      logprobs: null,
    },
  ],
  usage: { prompt_tokens: 2000, completion_tokens: 800, total_tokens: 2800 },
});
const GOOD =
  '{"summary":"Steady.","bests":"No new bests.","built":"Easy miles.","takeaway":"Rest tomorrow.","suggestedWorkoutIds":[]}';

const fakeAi = (reply: () => unknown) => {
  type Inputs = {
    messages: { role: string; content: string }[];
    chat_template_kwargs?: unknown;
    response_format: {
      type: string;
      json_schema: { schema: { required: string[] } };
    };
  };
  const calls: {
    model: string;
    inputs: Inputs;
    options: { signal: unknown };
  }[] = [];
  return {
    calls,
    ai: {
      run: async (m: string, inputs: unknown, options: unknown) => {
        const copy: Inputs = JSON.parse(JSON.stringify(inputs));
        const signal =
          typeof options === "object" && options !== null && "signal" in options
            ? options.signal
            : undefined;
        calls.push({ model: m, inputs: copy, options: { signal } });
        return reply();
      },
    },
  };
};

test("1872-S1 the writer asks GLM-4.7-Flash once and logs the token counts", async (t) => {
  const log = t.mock.method(console, "log", () => {});
  const { ai, calls } = fakeAi(() => answer(GOOD));
  const result = await model?.workersAiDebriefWriter(ai)(facts);
  assert.deepEqual(result, {
    summary: "Steady.",
    bests: "No new bests.",
    built: "Easy miles.",
    takeaway: "Rest tomorrow.",
    suggestedWorkoutIds: [],
  });
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.equal(c?.model, "@cf/zai-org/glm-4.7-flash");
  assert.equal(c?.inputs.response_format.type, "json_schema");
  assert.deepEqual(c?.inputs.response_format.json_schema.schema.required, [
    "summary",
    "bests",
    "built",
    "takeaway",
    "suggestedWorkoutIds",
  ]);
  assert.equal(c?.inputs.messages.length, 2);
  assert.equal(c?.inputs.messages[0]?.role, "system");
  assert.deepEqual(c?.inputs.messages[1], {
    role: "user",
    content: JSON.stringify(facts),
  });
  assert.ok(c?.options.signal instanceof AbortSignal);
  assert.equal(log.mock.calls.length, 1);
  assert.deepEqual(log.mock.calls[0]?.arguments, [
    JSON.stringify({
      debriefTokens: { input: 2000, output: 800, neurons: 40.12 },
    }),
  ]);
});

test("1872-S2 a cut-off, unreadable or failed answer rejects after one request", async (t) => {
  t.mock.method(console, "log", () => {});
  const cases: (() => unknown)[] = [
    () => answer(GOOD, "length"),
    () => answer("Steady."),
    () => {
      throw new Error("down");
    },
  ];
  for (const reply of cases) {
    const { ai, calls } = fakeAi(reply);
    if (!model) assert.fail("debriefModel is missing");
    await assert.rejects(async () => model.workersAiDebriefWriter(ai)(facts));
    assert.equal(calls.length, 1);
  }
});

const record = {
  id: "r1",
  startedAt: 0,
  durationSeconds: 60,
  load: null,
  source: "app",
  name: "x",
  version: 1,
  deleted: false,
  pointer: "p",
};

const handle = (
  db: ReturnType<typeof mod.memoryRideDebriefDb>,
  write: () => Promise<unknown>,
  now: number,
) =>
  mod.handleRideDebrief(
    {
      method: "POST",
      authorization: "Bearer t",
      body: { rideId: "r1", facts },
      now,
    },
    {
      auth,
      rides: { getRecord: async () => record },
      settings: {
        allSettings: async () => ({ rideDebrief: { value: true, at: 1 } }),
      },
      db,
      write,
    },
  );

const world = () => {
  let calls = 0;
  let release: (v: unknown) => void = () => {};
  let fail: (e: unknown) => void = () => {};
  let started: () => void = () => {};
  const firstCalled = new Promise<void>((r) => {
    started = r;
  });
  const write = () => {
    calls++;
    if (calls === 1) {
      started();
      return new Promise<unknown>((res, rej) => {
        release = res;
        fail = rej;
      });
    }
    return Promise.resolve({ summary: "B.", takeaway: "Two." });
  };
  return {
    write,
    firstCalled,
    count: () => calls,
    release: (v: unknown) => release(v),
    fail: (e: unknown) => fail(e),
  };
};

test("1872-S3 one request per Ride at a time", async (t) => {
  await t.test("a second request while one is writing gets 409", async () => {
    const w = world();
    const db = mod.memoryRideDebriefDb();
    const a = handle(db, w.write, 0);
    await w.firstCalled;
    const b = await handle(db, w.write, 1_000);
    w.release({ summary: "A.", takeaway: "One." });
    assert.deepEqual(b, {
      status: 409,
      body: { error: "The debrief is being written." },
    });
    assert.deepEqual(await a, {
      status: 200,
      body: { debrief: { summary: "A.", takeaway: "One." } },
    });
    assert.equal(w.count(), 1);
    assert.deepEqual(await db.get("user_1", "r1"), {
      debrief: { summary: "A.", takeaway: "One." },
      attempts: 1,
    });
  });
  await t.test("a request after 30 seconds takes over", async () => {
    const w = world();
    const db = mod.memoryRideDebriefDb();
    const a = handle(db, w.write, 0);
    await w.firstCalled;
    const b = await handle(db, w.write, 31_000);
    w.fail(new Error("late"));
    assert.deepEqual(b, {
      status: 200,
      body: { debrief: { summary: "B.", takeaway: "Two." } },
    });
    assert.deepEqual(await a, { status: 200, body: { debrief: null } });
    assert.equal(w.count(), 2);
    assert.deepEqual(await db.get("user_1", "r1"), {
      debrief: { summary: "B.", takeaway: "Two." },
      attempts: 2,
    });
  });
  await t.test("the Neon store claims and finishes the same way", async () => {
    const pg = new PGlite();
    const sql: Sql = async (strings, ...values) => {
      let text = strings[0] ?? "";
      for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
      return (await pg.query<Record<string, unknown>>(text, values)).rows;
    };
    const db = neonRideDebriefDb("unused", sql);
    const claims = [
      await db.claim("u", "r", 0, 0),
      await db.claim("u", "r", 1, 1_000),
      await db.claim("u", "r", 1, 31_000),
    ];
    await db.finish("u", "r", 0, { summary: "A.", takeaway: "One." });
    await db.finish("u", "r", 31_000, { summary: "B.", takeaway: "Two." });
    assert.deepEqual(claims, [true, false, true]);
    assert.deepEqual(await db.get("u", "r"), {
      debrief: { summary: "B.", takeaway: "Two." },
      attempts: 2,
    });
  });
});

test("1872-S4 the AI binding and the owner rule are recorded", () => {
  const NAME =
    "Only allow-listed ride numbers from Riders who opted in go to a model on Cloudflare";
  const wrangler = readFileSync(
    new URL("../../cloud/cloudflare/wrangler.toml", import.meta.url),
    "utf8",
  );
  assert.match(wrangler, /^\[ai\]\s*\nbinding = "AI"/m);
  const root = new URL("../../../../", import.meta.url);
  const ledger: { name: string; kind: string; check?: string }[] = JSON.parse(
    readFileSync(new URL("scripts/checks/guardrails.json", root), "utf8"),
  );
  const entries = ledger.filter((e) => e.name === NAME);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.kind, "mechanical");
  assert.equal(entries[0]?.check, "unit-tests");
  const claude = readFileSync(new URL("CLAUDE.md", root), "utf8");
  const section = claude.split("## Owner rules")[1]?.split("\n## ")[0] ?? "";
  assert.ok(
    section.split("\n").some((l) => l.startsWith("- **") && l.includes(NAME)),
  );
  assert.ok(
    readFileSync(new URL("docs/owner-rules.md", root), "utf8").includes(NAME),
  );
});

test("2125-S1 the system message says one Ride, not one indoor Ride", async (t) => {
  t.mock.method(console, "log", () => {});
  const { ai, calls } = fakeAi(() => answer(GOOD));
  await model?.workersAiDebriefWriter(ai)(facts);
  const first = calls[0]?.inputs.messages[0];
  assert.equal(first?.role, "system");
  assert.ok(
    first?.content.startsWith(
      "You are a cycling coach writing a short debrief of one Ride.",
    ),
  );
  assert.ok(!first?.content.includes("indoor"));
});

test("2139-S4 the system message tells the model to say nothing the JSON does not give", async (t) => {
  t.mock.method(console, "log", () => {});
  const { ai, calls } = fakeAi(() => answer(GOOD));
  await model?.workersAiDebriefWriter(ai)(facts);
  const content = calls[0]?.inputs.messages[0]?.content ?? "";
  assert.ok(
    content.startsWith(
      "You are a cycling coach writing a short debrief of one Ride.",
    ),
  );
  assert.ok(
    content.includes("Say nothing about anything the JSON does not give."),
  );
});

const NAMES = [
  "Active recovery",
  "Endurance",
  "Tempo",
  "Threshold",
  "VO2max",
  "Anaerobic",
  "Neuromuscular",
];
const zoneList = (n: number, seconds: Record<number, number>) =>
  ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"].slice(0, n).map((zone, i) => ({
    zone,
    name: NAMES[i] ?? "",
    seconds: seconds[i] ?? 0,
    percent: seconds[i] ?? 0,
  }));
const F: RideFacts = {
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
const A = {
  summary: "A tempo Ride of 1 minute 40 seconds: 30 seconds in Tempo.",
  bests: "Your best minute was 145 W.",
  built: "It built aerobic endurance and muscular endurance.",
  takeaway: "Rest tomorrow.",
};

test("2150-S3 the writer asks for four parts and refuses a wrong answer", async (t) => {
  t.mock.method(console, "log", () => {});
  const good = { ...A, suggestedWorkoutIds: [] };
  const ok = fakeAi(() => answer(JSON.stringify(good)));
  assert.deepEqual(await model?.workersAiDebriefWriter(ok.ai)(F), good);
  const c = ok.calls[0];
  assert.deepEqual(c?.inputs.response_format.json_schema.schema.required, [
    "summary",
    "bests",
    "built",
    "takeaway",
    "suggestedWorkoutIds",
  ]);
  const system = c?.inputs.messages[0]?.content ?? "";
  assert.ok(
    system.startsWith(
      "You are a cycling coach writing a short debrief of one Ride.",
    ),
  );
  assert.ok(
    system.includes("Say nothing about anything the JSON does not give."),
  );
  assert.ok(
    system.includes(
      "Write times as seconds under a minute, whole minutes (rounded down) under an hour, then hours and minutes.",
    ),
  );
  const { bests: _bests, ...noBests } = good;
  for (const bad of [
    noBests,
    { ...good, bests: "Your best minute was 151 W." },
  ]) {
    const w = fakeAi(() => answer(JSON.stringify(bad)));
    if (!model) assert.fail("debriefModel is missing");
    const writer = model.workersAiDebriefWriter(w.ai);
    await assert.rejects(async () => writer(F));
    assert.equal(w.calls.length, 1);
    const db = mod.memoryRideDebriefDb();
    const reply = await mod.handleRideDebrief(
      {
        method: "POST",
        authorization: "Bearer t",
        body: { rideId: "r1", facts: F },
        now: 0,
      },
      {
        auth,
        rides: { getRecord: async () => record },
        settings: {
          allSettings: async () => ({ rideDebrief: { value: true, at: 1 } }),
        },
        db,
        write: writer,
      },
    );
    assert.deepEqual(reply, { status: 200, body: { debrief: null } });
    assert.deepEqual(await db.get("user_1", "r1"), {
      debrief: null,
      attempts: 1,
    });
  }
});

const FOUR = {
  summary: "New.",
  bests: "No new bests.",
  built: "Easy miles.",
  takeaway: "Rest.",
};
const postRide = (
  db: ReturnType<typeof mod.memoryRideDebriefDb>,
  write: () => Promise<unknown>,
) =>
  mod.handleRideDebrief(
    {
      method: "POST",
      authorization: "Bearer t",
      body: { rideId: "r1", facts },
      now: 0,
    },
    {
      auth,
      rides: {
        getRecord: async () => ({
          id: "r1",
          startedAt: 0,
          durationSeconds: 60,
          load: null,
          source: "app",
          name: "x",
          version: 1,
          deleted: false,
          pointer: "p",
        }),
      },
      settings: {
        allSettings: async () => ({ rideDebrief: { value: true, at: 1 } }),
      },
      db,
      write,
    },
  );
const oldRow = async () => {
  const db = mod.memoryRideDebriefDb();
  for (let i = 0; i < 3; i++) await db.claim("user_1", "r1", i, i * 1_000_000);
  await db.finish("user_1", "r1", 2_000_000, {
    summary: "Old.",
    takeaway: "Old.",
  });
  return db;
};

test("2152-S2 a debrief written before the four parts is written again once", async () => {
  let calls = 0;
  const db = await oldRow();
  const write = async () => {
    calls++;
    return FOUR;
  };
  assert.deepEqual(await postRide(db, write), {
    status: 200,
    body: { debrief: FOUR },
  });
  assert.deepEqual(await db.get("user_1", "r1"), {
    debrief: FOUR,
    attempts: 1,
  });
  assert.deepEqual(await postRide(db, write), {
    status: 200,
    body: { debrief: FOUR },
  });
  assert.equal(calls, 1);
});

test("2152-S2 a failing writer never brings the old debrief back", async () => {
  let calls = 0;
  const db = await oldRow();
  const write = async () => {
    calls++;
    throw new Error("down");
  };
  for (let i = 0; i < 4; i++)
    assert.deepEqual(await postRide(db, write), {
      status: 200,
      body: { debrief: null },
    });
  assert.equal(calls, 3);
});

test("2152-S3 the Neon store claims an old debrief once and keeps a four-part one", async () => {
  const pg = new PGlite();
  const sql: Sql = async (strings, ...values) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  const db = neonRideDebriefDb("unused", sql);
  await db.get("u", "r");
  await sql`insert into rider_ride_debriefs (user_id, ride_id, debrief, attempts)
    values ('u', 'r', ${JSON.stringify({ summary: "Old.", takeaway: "Old." })}::jsonb, 2)`;
  assert.equal(await db.claim("u", "r", 0, 100_000), true);
  assert.deepEqual(await db.get("u", "r"), { debrief: null, attempts: 1 });
  await db.finish("u", "r", 100_000, FOUR);
  assert.equal(await db.claim("u", "r", 0, 200_000), false);
});

test("2157-S2 the writer rejects with a DebriefFailure naming why", async (t) => {
  t.mock.method(console, "log", () => {});
  const named = (name: string) => () => {
    const e = new Error("slow");
    e.name = name;
    throw e;
  };
  const cases: [() => unknown, string, string | undefined][] = [
    [named("TimeoutError"), "timeout", undefined],
    [named("AbortError"), "timeout", undefined],
    [() => ({ usage: {} }), "no-answer", undefined],
    [() => answer(GOOD, "length"), "cut-off", undefined],
    [() => answer("not json"), "no-json", undefined],
    [() => answer('{"takeaway":"x"}'), "no-json", undefined],
    [
      () =>
        answer(
          JSON.stringify({
            summary: "Steady.",
            bests: "Your best minute was 151 W.",
            built: "Easy miles.",
            takeaway: "Rest tomorrow.",
            suggestedWorkoutIds: [],
          }),
        ),
      "refused",
      "number",
    ],
  ];
  for (const [reply, reason, check] of cases) {
    const { ai } = fakeAi(reply);
    if (!model) assert.fail("debriefModel is missing");
    const failure = await model
      .workersAiDebriefWriter(ai)(facts)
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    assert.ok(
      model.DebriefFailure && failure instanceof model.DebriefFailure,
      reason,
    );
    assert.equal(failure.reason, reason);
    assert.equal(failure.check, check);
  }
});

test("2172-S1 the request turns thinking off", async (t) => {
  t.mock.method(console, "log", () => {});
  const { ai, calls } = fakeAi(() => answer(GOOD));
  await model?.workersAiDebriefWriter(ai)(facts);
  assert.deepEqual(calls[0]?.inputs.chat_template_kwargs, {
    enable_thinking: false,
  });
});

test("2172-S2 the system message tells the model to copy numbers exactly", async (t) => {
  t.mock.method(console, "log", () => {});
  const { ai, calls } = fakeAi(() => answer(GOOD));
  await model?.workersAiDebriefWriter(ai)(facts);
  assert.ok(
    calls[0]?.inputs.messages[0]?.content.includes(
      "Copy each number exactly as given; do not add, subtract, average or round numbers together.",
    ),
  );
});
