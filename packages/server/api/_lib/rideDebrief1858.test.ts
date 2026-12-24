import assert from "node:assert/strict";
import { test } from "node:test";
import { type Analysis, rideFacts } from "@turbo/core";
import type { Auth } from "./auth.js";

const mod = await import("./rideDebrief.js").catch(() => undefined);

const auth: Auth = {
  verify: async (t) => (t === "t" ? { userId: "user_1" } : null),
};
const bare: unknown = { laps: [], ridden: null, planned: null };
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
      put: async () => {},
    },
    write:
      mode === "none"
        ? undefined
        : async (f: unknown) => {
            calls.push(f);
            if (mode === "throw") throw new Error("down");
            return { summary: "Steady.", takeaway: "Rest tomorrow." };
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
      debrief: { summary: "Steady.", takeaway: "Rest tomorrow." },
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
