import assert from "node:assert/strict";
import { it } from "node:test";

const mod = await import("./intervals-prove.mjs").catch(() => ({}));

function fake(answers) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, ...init });
    const body = answers[calls.length - 1];
    return { ok: true, status: 200, json: async () => body };
  };
  return { calls, fetch };
}

const BASE = "https://intervals.icu/api/v1/athlete/i123";

it("2442-S3 the proof sends, reads back, compares and removes", async () => {
  const { calls, fetch } = fake([
    [{ id: 77, external_id: "btc-prove-2027-01-15" }],
    {
      workout_doc: {
        duration: 3600,
        steps: [
          { duration: 600 },
          { reps: 5, steps: [{ duration: 180 }, { duration: 120 }] },
          { duration: 1200 },
          { duration: 300 },
        ],
      },
    },
    {},
    [],
  ]);
  const lines = [];
  const code = await mod.proveIntervals?.({
    env: { INTERVALS_ATHLETE_ID: "i123", INTERVALS_API_KEY: "k3y-never-shown" },
    fetch,
    log: (l) => lines.push(l),
    today: "2027-01-01",
  });
  assert.equal(code, 0);
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.url}`),
    [
      `POST ${BASE}/events/bulk?upsert=true`,
      `GET ${BASE}/events/77`,
      `PUT ${BASE}/events/bulk-delete`,
      `GET ${BASE}/events?oldest=2027-01-15&newest=2027-01-15`,
    ],
  );
  assert.deepEqual(JSON.parse(calls[0].body), [
    {
      category: "WORKOUT",
      start_date_local: "2027-01-15T00:00:00",
      type: "Ride",
      name: "btc proof",
      description:
        "- 10m ramp 50-75%\n\n5x\n- 3m 105%\n- 2m 55%\n\n- 20m 65%\n- 5m 50%",
      external_id: "btc-prove-2027-01-15",
    },
  ]);
  assert.deepEqual(JSON.parse(calls[2].body), [
    { external_id: "btc-prove-2027-01-15" },
  ]);
  const auth = `Basic ${Buffer.from("API_KEY:k3y-never-shown").toString("base64")}`;
  for (const c of calls) assert.equal(c.headers.Authorization, auth);
  const steps = "600 180 120 180 120 180 120 180 120 180 120 1200 300";
  assert.deepEqual(lines, [
    `btc:           13 Steps, 1h00m, ${steps}`,
    `intervals.icu: 13 Steps, 1h00m, ${steps}`,
    "Same Steps and total time.",
    "Removed: nothing left on 2027-01-15.",
  ]);
  assert.ok(!lines.some((l) => l.includes("k3y-never-shown")));
});

it("2442-S4 without the key nothing is sent", async () => {
  const { calls, fetch } = fake([]);
  const lines = [];
  const code = await mod.proveIntervals?.({
    env: { INTERVALS_ATHLETE_ID: "i123" },
    fetch,
    log: (l) => lines.push(l),
    today: "2027-01-01",
  });
  assert.equal(code, 1);
  assert.equal(calls.length, 0);
  assert.deepEqual(lines, [
    "Set INTERVALS_ATHLETE_ID and INTERVALS_API_KEY first.",
  ]);
});
