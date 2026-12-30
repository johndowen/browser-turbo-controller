import { expect, it } from "vitest";
import { parseWorkout, planWorkout } from "./workout.js";

const rebuild = await import("./rebuildWorkout.js").catch(() => undefined);

function at<T>(items: readonly T[], index: number): T {
  const value = items[index];
  if (value === undefined) throw new Error("index out of range");
  return value;
}

const WOBBLE = [0, 6, -4, 8, -8, 3, -6, 5, -3, -1];
const START = Date.UTC(2026, 10, 13, 18, 0, 0);

type Part =
  | { seconds: number; watts: number }
  | { seconds: number; from: number; to: number };

function record(parts: Part[]) {
  const samples: { ts: number; power: number | null }[] = [];
  for (const part of parts) {
    for (let i = 0; i < part.seconds; i++) {
      const base =
        "watts" in part
          ? part.watts
          : part.from + ((part.to - part.from) * i) / part.seconds;
      const k = samples.length;
      samples.push({ ts: START + k * 1000, power: base + at(WOBBLE, k % 10) });
    }
  }
  return samples;
}

function roundTrip(text: string, seconds: number) {
  const parsed = parseWorkout(text);
  expect(parsed.ok).toBe(true);
  if (parsed.ok) {
    expect(
      Math.abs(planWorkout(parsed.workout, null).durationSeconds - seconds),
    ).toBeLessThanOrEqual(60);
  }
}

it("2092-S1 steady steps and a repeat are rebuilt as percentages of FTP", () => {
  const parts: Part[] = [{ seconds: 600, watts: 150 }];
  for (let i = 0; i < 5; i++)
    parts.push({ seconds: 180, watts: 280 }, { seconds: 120, watts: 120 });
  parts.push({ seconds: 300, watts: 100 });
  const result = rebuild?.rebuildWorkout(record(parts), 250);
  expect(result).toEqual({
    ok: true,
    text: "-10m 60%\n\n5x\n-3m 112%\n-2m 48%\n\n-5m 40%",
  });
  roundTrip(result?.ok ? result.text : "", 2400);
});

it("2092-S2 targets follow today's FTP", () => {
  const result = rebuild?.rebuildWorkout(
    record([
      { seconds: 300, watts: 125 },
      { seconds: 240, watts: 200 },
      { seconds: 240, watts: 250 },
      { seconds: 240, watts: 200 },
      { seconds: 180, watts: 300 },
      { seconds: 300, watts: 125 },
    ]),
    220,
  );
  expect(result).toEqual({
    ok: true,
    text: "-5m 57%\n-4m 91%\n-4m 114%\n-4m 91%\n-3m 136%\n-5m 57%",
  });
  roundTrip(result?.ok ? result.text : "", 1500);
});

it("2092-S3 steady climbs and falls are rebuilt as ramps", () => {
  const result = rebuild?.rebuildWorkout(
    record([
      { seconds: 300, watts: 125 },
      { seconds: 480, from: 150, to: 250 },
      { seconds: 180, watts: 250 },
      { seconds: 360, from: 225, to: 125 },
    ]),
    250,
  );
  expect(result).toEqual({
    ok: true,
    text: "-5m 50%\n-8m ramp 60-100%\n-3m 100%\n-6m ramp 90-50%",
  });
  roundTrip(result?.ok ? result.text : "", 1320);
});

it("2092-S4 recordings with too little power or no FTP give a reason", () => {
  const ts = record([{ seconds: 2400, watts: 0 }]).map((s) => s.ts);
  const make = (f: (k: number) => number | null) =>
    ts.map((t, k) => ({ ts: t, power: f(k) }));
  expect(
    rebuild?.rebuildWorkout(
      make(() => null),
      250,
    ),
  ).toEqual({ ok: false, reason: "no-power" });
  expect(
    rebuild?.rebuildWorkout(
      make((k) => (k < 59 ? 200 : k < 120 ? 0 : null)),
      250,
    ),
  ).toEqual({ ok: false, reason: "no-power" });
  expect(
    rebuild?.rebuildWorkout(
      make((k) => (k < 60 ? 200 : null)),
      250,
    ),
  ).toEqual({
    ok: true,
    text: "-1m 80%",
  });
  const full: Part[] = [{ seconds: 600, watts: 150 }];
  expect(rebuild?.rebuildWorkout(record(full), 0)).toEqual({
    ok: false,
    reason: "no-ftp",
  });
});

function intervals(
  on: number,
  onW: number,
  off: number,
  offW: number,
  times: number,
): Part[] {
  const parts: Part[] = [{ seconds: 600, watts: 150 }];
  for (let i = 0; i < times; i++)
    parts.push({ seconds: on, watts: onW }, { seconds: off, watts: offW });
  parts.push({ seconds: 300, watts: 125 });
  return parts;
}

it("2264-S2 short efforts are kept as steps", () => {
  expect(
    rebuild?.rebuildWorkout(record(intervals(15, 375, 15, 100, 10)), 250),
  ).toEqual({
    ok: true,
    text: "-10m 60%\n\n10x\n-15s 150%\n-15s 40%\n\n-5m 50%",
  });
  expect(
    rebuild?.rebuildWorkout(record(intervals(60, 300, 60, 100, 6)), 250),
  ).toEqual({
    ok: true,
    text: "-10m 60%\n\n6x\n-1m 120%\n-1m 40%\n\n-5m 50%",
  });
  const thirty = rebuild?.rebuildWorkout(
    record(intervals(30, 300, 30, 100, 10)),
    250,
  );
  expect(thirty).toEqual({
    ok: true,
    text: "-10m 60%\n\n10x\n-30s 120%\n-30s 40%\n\n-5m 50%",
  });
  roundTrip(thirty?.ok ? thirty.text : "", 1500);
});

it("2264-S3 stops at the start, middle and end are left out", () => {
  const samples = record([
    { seconds: 20, watts: 150 },
    { seconds: 600, watts: 150 },
    { seconds: 60, watts: 150 },
    { seconds: 600, watts: 200 },
    { seconds: 30, watts: 200 },
  ]);
  for (let k = 0; k < 20; k++) at(samples, k).power = 0;
  for (let k = 620; k < 680; k++) at(samples, k).power = 0;
  for (let k = 1280; k < 1310; k++) at(samples, k).power = null;
  const result = rebuild?.rebuildWorkout(samples, 250);
  expect(result).toEqual({ ok: true, text: "-10m 60%\n-10m 80%" });
  roundTrip(result?.ok ? result.text : "", 1200);
});

type RoadPart = { seconds: number; watts: number | null; speed: number };

function road(parts: RoadPart[]) {
  const samples: { ts: number; power: number | null; speed: number }[] = [];
  for (const part of parts) {
    for (let i = 0; i < part.seconds; i++) {
      const k = samples.length;
      samples.push({
        ts: START + k * 1000,
        power:
          part.watts !== null && part.watts > 0
            ? part.watts + at(WOBBLE, k % 10)
            : part.watts,
        speed: part.speed,
      });
    }
  }
  return samples;
}

it("2273-S1 a road Ride is rebuilt at 3-second smoothing, standing still left out and coasting kept easy", () => {
  const result = rebuild?.rebuildWorkout(
    road([
      { seconds: 1800, watts: 200, speed: 8 },
      { seconds: 30, watts: 400, speed: 9 },
      { seconds: 600, watts: 150, speed: 7 },
      { seconds: 300, watts: 0, speed: 0 },
      { seconds: 1800, watts: 225, speed: 8 },
      { seconds: 120, watts: 0, speed: 12 },
      { seconds: 12, watts: 500, speed: 10 },
      { seconds: 1800, watts: 175, speed: 8 },
      { seconds: 600, watts: null, speed: 0 },
      { seconds: 1500, watts: 150, speed: 7 },
    ]),
    250,
    { smoothingSeconds: 3 },
  );
  expect(result).toEqual({
    ok: true,
    text: "-30m 80%\n-30s 160%\n-10m 60%\n-30m 90%\n-2m 40%\n-12s 200%\n-30m 70%\n-25m 60%",
  });
  roundTrip(result?.ok ? result.text : "", 7662);
  expect(
    rebuild?.rebuildWorkout(
      road([
        { seconds: 59, watts: 200, speed: 8 },
        { seconds: 7200, watts: 0, speed: 8 },
      ]),
      250,
      { smoothingSeconds: 3 },
    ),
  ).toEqual({ ok: false, reason: "no-power" });
});

it("2280-S1 a road Ride keeps its surges in steps no shorter than the smoothing", () => {
  const parts = () =>
    road([
      { seconds: 600, watts: 200, speed: 8 },
      { seconds: 60, watts: 0, speed: 0 },
      { seconds: 30, watts: 0, speed: 8 },
      { seconds: 300, watts: 300, speed: 8 },
      { seconds: 8, watts: 0, speed: 8 },
      { seconds: 292, watts: 300, speed: 8 },
    ]);
  const expected: Record<number, string> = {
    5: "-10m 80%\n-30s 40%\n-5m 120%\n-5s 40%\n-5s 72%\n-4m50s 120%",
    10: "-10m 80%\n-30s 40%\n-5m 120%\n-10s 24%\n-4m50s 120%",
    20: "-10m 80%\n-20s 40%\n-20s 80%\n-4m40s 120%\n-20s 72%\n-4m50s 120%",
    30: "-10m 80%\n-30s 40%\n-5m 120%\n-30s 88%\n-4m30s 120%",
  };
  for (const s of [5, 10, 20, 30]) {
    const result = rebuild?.rebuildWorkout(parts(), 250, {
      smoothingSeconds: s,
    });
    expect(result).toEqual({ ok: true, text: expected[s] });
    roundTrip(result?.ok ? result.text : "", 1230);
  }
});

it("2280-S2 hill repeats, a long road Ride and the refusals at coarse smoothing", () => {
  const hills = Array.from({ length: 600 }, (_, k) => ({
    ts: START + k * 1000,
    power: k % 60 < 12 ? 400 : 200,
    speed: 8,
  }));
  const texts: Record<number, string> = {
    5: "10x\n-10s 200%\n-5s 140%\n-45s 100%",
    10: "10x\n-10s 200%\n-10s 120%\n-40s 100%",
    20: "10x\n-20s 160%\n-40s 100%",
    30: "10x\n-30s 140%\n-30s 100%",
  };
  for (const s of [5, 10, 20, 30]) {
    expect(
      rebuild?.rebuildWorkout(hills, 200, { smoothingSeconds: s }),
    ).toEqual({
      ok: true,
      text: texts[s],
    });
  }
  const long = rebuild?.rebuildWorkout(
    road([
      { seconds: 1800, watts: 200, speed: 8 },
      { seconds: 30, watts: 400, speed: 9 },
      { seconds: 600, watts: 150, speed: 7 },
      { seconds: 300, watts: 0, speed: 0 },
      { seconds: 1800, watts: 225, speed: 8 },
      { seconds: 120, watts: 0, speed: 12 },
      { seconds: 12, watts: 500, speed: 10 },
      { seconds: 1800, watts: 175, speed: 8 },
      { seconds: 600, watts: null, speed: 0 },
      { seconds: 1500, watts: 150, speed: 7 },
    ]),
    250,
    { smoothingSeconds: 30 },
  );
  expect(long).toEqual({
    ok: true,
    text: "-30m 80%\n-30s 160%\n-10m 60%\n-30m 90%\n-2m 40%\n-30s 122%\n-29m30s 70%\n-25m12s 60%",
  });
  roundTrip(long?.ok ? long.text : "", 7662);
  expect(
    rebuild?.rebuildWorkout(
      road([
        { seconds: 59, watts: 200, speed: 8 },
        { seconds: 7200, watts: 0, speed: 8 },
      ]),
      250,
      { smoothingSeconds: 30 },
    ),
  ).toEqual({ ok: false, reason: "no-power" });
  expect(rebuild?.rebuildWorkout(hills, 0, { smoothingSeconds: 30 })).toEqual({
    ok: false,
    reason: "no-ftp",
  });
});
