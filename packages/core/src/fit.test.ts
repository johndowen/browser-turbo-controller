// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// Behaviour tests for FIT export: a finished Ride File in, FIT bytes out, checked
// by decoding the bytes with Garmin's standard FIT parser.
import { Decoder, Stream } from "@garmin/fitsdk";
import { describe, expect, it } from "vitest";
import {
  analyseRide,
  exportFit,
  findInterruptedRide,
  foldRideFile,
  memoryRideFileStore,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const WORKOUT = `Warmup
-30s 50%

Sets 3x
-20s 150%
-40s 50%`;

async function ride(opts: { pause?: boolean; crash?: boolean } = {}) {
  const store = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const clock = { now: () => now };
  const turbo = simulatedTurbo();
  const strap = simulatedHeartRateStrap(140);
  const started = Ride.start({
    name: "Over-unders",
    text: WORKOUT,
    ftp: 200,
    turbo,
    heartRateStrap: strap,
    clock,
    file: store.file("r1"),
  });
  if (!started.ok) throw new Error(started.message);
  let r = started.ride;
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      now += 1000;
      r.tick();
    }
  };
  turbo.setPedalling(true);
  turbo.setPower(150);
  r.tick();
  run(40);
  if (opts.pause) {
    r.pause();
    now += 30_000;
    r.resume();
  }
  if (opts.crash) {
    now += 20_000;
    const found = await findInterruptedRide(store);
    if (!found) throw new Error("expected an interrupted Ride");
    const recovered = Ride.recover({
      file: store.file(found.id, found.lines),
      clock,
    });
    if (!recovered.ok) throw new Error(recovered.message);
    r = recovered.ride;
    r.pairTurbo(turbo);
    r.resume();
  }
  run(150);
  r.finish();
  return store;
}

function decode(bytes: Uint8Array) {
  const decoder = new Decoder(Stream.fromByteArray(Array.from(bytes)));
  expect(decoder.isFIT()).toBe(true);
  expect(decoder.checkIntegrity()).toBe(true);
  const { messages, errors } = decoder.read();
  expect(errors).toEqual([]);
  return messages;
}

const secs = (d: unknown) =>
  d instanceof Date ? d.getTime() / 1000 : typeof d === "number" ? d : NaN;

describe("exportFit", () => {
  it("decodes with a standard FIT parser and the records match the Ride File samples", async () => {
    const lines = await (await ride()).read("r1");
    const state = foldRideFile(lines);
    const m = decode(exportFit(lines));
    expect(m.recordMesgs).toHaveLength(state.samples.length);
    m.recordMesgs!.forEach((rec, i) => {
      const s = state.samples[i]!;
      expect(secs(rec.timestamp)).toBe(s.ts / 1000);
      expect(rec.power).toBe(s.power);
      expect(rec.heartRate).toBe(s.heartRate);
    });
    expect(m.fileIdMesgs![0]!.type).toBe("activity");
  });

  it("has a lap message per Lap whose averages match Analysis", async () => {
    const lines = await (await ride()).read("r1");
    const a = analyseRide(lines);
    const m = decode(exportFit(lines));
    expect(m.lapMesgs).toHaveLength(a.laps.length);
    m.lapMesgs!.forEach((lap, i) => {
      expect(lap.avgPower).toBe(Math.round(a.laps[i]!.averagePower!));
      expect(lap.avgHeartRate).toBe(Math.round(a.laps[i]!.averageHeartRate!));
      expect(lap.totalTimerTime).toBe(a.laps[i]!.sampleCount);
    });
  });

  it("leaves heart rate and cadence out of records that have none", async () => {
    const lines = (await (await ride()).read("r1")).map((l) =>
      l.replace('"heartRate":140', '"heartRate":null'),
    );
    const m = decode(exportFit(lines));
    expect(m.recordMesgs!.every((r) => r.heartRate === undefined)).toBe(true);
  });

  it("shows a Pause as a timer gap with no fabricated records", async () => {
    const lines = await (await ride({ pause: true })).read("r1");
    const state = foldRideFile(lines);
    const m = decode(exportFit(lines));
    expect(m.recordMesgs).toHaveLength(state.samples.length);
    const times = m.recordMesgs!.map((r) => secs(r.timestamp));
    const jumps = times.flatMap((t, i) =>
      i > 0 && t - times[i - 1]! > 1 ? [t - times[i - 1]!] : [],
    );
    expect(jumps).toEqual([31]);
    const timer = m
      .eventMesgs!.filter((e) => e.event === "timer")
      .map((e) => e.eventType);
    expect(timer).toEqual(["start", "stopAll", "start", "stopAll"]);
    const session = m.sessionMesgs![0]!;
    expect(session.totalTimerTime).toBe(state.samples.length);
    expect(session.totalElapsedTime).toBeGreaterThan(state.samples.length + 29);
  });

  it("exports a Resumed Ride as one activity with the crash as a timer gap", async () => {
    const lines = await (await ride({ crash: true })).read("r1");
    const state = foldRideFile(lines);
    expect(state.pauses.some((p) => p.reason === "crash-recovery")).toBe(true);
    const m = decode(exportFit(lines));
    expect(m.activityMesgs).toHaveLength(1);
    expect(m.sessionMesgs).toHaveLength(1);
    expect(m.fileIdMesgs).toHaveLength(1);
    expect(m.recordMesgs).toHaveLength(state.samples.length);
    expect(m.eventMesgs!.filter((e) => e.eventType === "stopAll").length).toBe(
      2,
    );
  });

  it("carries work, Normalized power, Load, FTP, Workout name and virtual cycling flags", async () => {
    const lines = await (await ride()).read("r1");
    const a = analyseRide(lines);
    const m = decode(exportFit(lines));
    const session = m.sessionMesgs![0]!;
    expect(session.sport).toBe("cycling");
    expect(session.subSport).toBe("virtualActivity");
    expect(session.totalWork).toBe(Math.round(a.ridden!.workKj * 1000));
    expect(session.normalizedPower).toBe(Math.round(a.ridden!.normalizedPower));
    expect(session.trainingStressScore).toBeCloseTo(a.ridden!.load, 0);
    expect(session.intensityFactor).toBeCloseTo(a.ridden!.intensityFactor, 2);
    expect(session.thresholdPower).toBe(200);
    expect(m.workoutMesgs).toHaveLength(1);
    expect(m.workoutMesgs![0]!.wktName).toBe("Over-unders");
  });

  it("refuses a Ride that has not finished", async () => {
    const lines = (await (await ride()).read("r1")).slice(0, 20);
    expect(() => exportFit(lines)).toThrow();
  });
});
