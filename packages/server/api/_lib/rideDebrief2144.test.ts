import assert from "node:assert/strict";
import { test } from "node:test";
import { type Analysis, rideFacts } from "@turbo/core";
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

test("2144-S4 the four-week facts are accepted and a changed shape is refused", async () => {
  const sent = {
    ...s1Facts,
    lastFourWeeks: { rides: 2, hours: 1.5, enduranceHours: 1 },
    fourWeeksBefore: { rides: 1, hours: 2, enduranceHours: 1 },
    enduranceBase: "steady",
  };
  const good = setup();
  assert.equal((await good.post({ rideId: "r1", facts: sent })).status, 200);
  assert.deepEqual(good.calls, [sent]);
  for (const bad of [
    { lastFourWeeks: { ...sent.lastFourWeeks, ids: ["a"] } },
    { fourWeeksBefore: { rides: "1", hours: 2 } },
    { enduranceBase: "rising" },
  ]) {
    const s = setup();
    assert.equal(
      (await s.post({ rideId: "r1", facts: { ...sent, ...bad } })).status,
      400,
    );
    assert.equal(s.calls.length, 0);
  }
});
