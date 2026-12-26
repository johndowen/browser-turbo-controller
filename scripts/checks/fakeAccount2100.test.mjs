import assert from "node:assert/strict";
import { it } from "node:test";

const fake = await import("../../e2e/fakeAccount.ts").catch(() => undefined);
const core = await import("../../packages/core/src/index.ts").catch(
  () => undefined,
);

const send = (store, method, path, body) =>
  store?.answer({
    method,
    url: `http://127.0.0.1${path}`,
    body: body === undefined ? null : JSON.stringify(body),
  });

const T = Date.parse("2026-11-11T10:00:00Z");
const r1 = (lines = ["{}"]) => ({
  id: "r1",
  startedAt: T,
  durationSeconds: 1800,
  load: 40,
  source: "recorded",
  name: "Evening",
  summary: { name: "Evening", startedAt: T, durationSeconds: 1800, load: 40 },
  lines,
});
const plan = {
  date: "2026-11-12",
  name: "Threshold",
  text: "-10m 90%",
  load: 30,
};
const listed = {
  id: "r1",
  startedAt: T,
  durationSeconds: 1800,
  load: 40,
  name: "Evening",
  summary: { name: "Evening", startedAt: T, durationSeconds: 1800, load: 40 },
};
const held = (lines) => {
  const store = fake?.accountStore();
  send(store, "PUT", "/api/records-rides", r1(lines));
  send(store, "PUT", "/api/records-plans", plan);
  return store;
};
const cal = (store, q) => send(store, "GET", `/api/calendar${q}`);

it("2100-S1 the fake account answers the Calendar list", () => {
  assert.deepEqual(cal(held(), "?from=2026-11-01&to=2026-11-30&tz=0"), {
    status: 200,
    json: { rides: [listed], plans: [plan] },
  });
});

it("2100-S2 the Calendar list keeps to the range, the zone and deletes", () => {
  const store = held();
  const a = cal(store, "?from=2026-11-12&to=2026-11-30&tz=0");
  assert.deepEqual(a?.json.rides, []);
  assert.deepEqual(a?.json.plans, [plan]);
  const b = cal(store, "?from=2026-11-12&to=2026-11-30&tz=-840");
  assert.deepEqual(b?.json.rides, [listed]);
  send(store, "DELETE", "/api/records-rides?id=r1");
  const c = cal(store, "?from=2026-11-01&to=2026-11-30&tz=0");
  assert.deepEqual(c?.json.rides, []);
});

it("2100-S3 the Calendar list refuses a missing range", () => {
  const store = held();
  assert.deepEqual(cal(store, ""), {
    status: 400,
    json: { error: "Bad date range." },
  });
  assert.equal(send(store, "GET", "/api/coach-debrief")?.status, 503);
});

it("2100-S4 the fake account answers a stored Ride's lines and analysis", async () => {
  const start = T;
  const objs = [
    {
      type: "ride-start",
      ts: start,
      name: "Sweet",
      text: "Warmup\n-2m 50%",
      ftp: 200,
      steps: [
        {
          line: 2,
          label: "Warmup",
          durationSeconds: 120,
          target: { kind: "steady", value: 100, unit: "w" },
          repetition: null,
        },
      ],
      heartRateStrap: false,
      powerMeter: false,
      speedModel: {
        riderWeight: 75,
        bikeMass: 9,
        cda: 0.32,
        crr: 0.004,
        airDensity: 1.2,
        drivetrainEfficiency: 0.975,
      },
    },
    { type: "pedal", ts: start + 1000 },
    ...[2, 3, 4, 5, 6].map((s) => ({
      type: "sample",
      ts: start + s * 1000,
      power: 100,
      heartRate: null,
      cadence: 90,
      target: 100,
      adjustment: 0,
      speed: 7.263,
      distance: 7.26 * (s - 1),
    })),
    { type: "finish", ts: start + 6000 },
  ];
  const lines = objs.map((o) => JSON.stringify(o));
  const store = held(lines);
  assert.deepEqual(send(store, "GET", "/api/records-rides?stored=r1"), {
    status: 200,
    json: { lines },
  });
  const one = send(store, "GET", "/api/records-rides?ride=r1");
  assert.deepEqual(one, {
    status: 200,
    json: { analysis: core?.analyseRide(lines), hasPower: true },
  });
  const none = { status: 404, json: { error: "No such Ride." } };
  assert.deepEqual(send(store, "GET", "/api/records-rides?ride=nope"), none);
  assert.deepEqual(send(store, "GET", "/api/records-rides?stored=nope"), none);
  const all = send(store, "GET", "/api/records-rides?since=0");
  assert.ok(!JSON.stringify(all).includes('"lines"'));
});
