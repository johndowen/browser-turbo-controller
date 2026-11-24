import { describe, expect, it } from "vitest";
import {
  analyseRide,
  foldRideFile,
  lapTable,
  memoryRideFile,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const FTP = 200;
const WORKOUT = `Warmup\n-1m ramp 50-100%\n\nSets 2x\n-30s 100%\n-30s 150w`;

function ride(heartRate = true) {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "W",
    text: WORKOUT,
    ftp: FTP,
    turbo,
    heartRateStrap: heartRate ? simulatedHeartRateStrap(130) : null,
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
    }
  };
  turbo.setPedalling(true);
  run(1);
  return { ride: result.ride, run, file };
}

describe("Lap table", () => {
  it("has one row per Step in Workout order, repeat blocks unrolled, with plan targets", () => {
    const rows = lapTable(ride().ride.state);
    expect(rows.map((r) => r.label)).toEqual([
      "Warmup",
      "Sets",
      "Sets",
      "Sets",
      "Sets",
    ]);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({
      startSeconds: 0,
      durationSeconds: 60,
      targetFromWatts: 100,
      targetToWatts: 200,
      targetFromPercent: 50,
      targetToPercent: 100,
    });
    expect(rows[1]).toMatchObject({
      targetFromWatts: 200,
      targetToWatts: 200,
      targetFromPercent: 100,
    });
    expect(rows[2]).toMatchObject({
      targetFromWatts: 150,
      targetFromPercent: 75,
    });
    expect(rows[3]?.repetition).toEqual({ index: 2, count: 2 });
  });

  it("marks the current Step, completed and upcoming ones", () => {
    const { ride: r, run } = ride();
    run(70);
    const rows = lapTable(r.state);
    expect(rows.map((x) => x.status)).toEqual([
      "completed",
      "current",
      "upcoming",
      "upcoming",
      "upcoming",
    ]);
  });

  it("shows averages for completed and current rows, none for upcoming", () => {
    const { ride: r, run } = ride();
    run(70);
    const s = r.state;
    const rows = lapTable(s);
    const first = s.samples.slice(0, 60);
    expect(rows[0]?.averagePower).toBeCloseTo(
      first.reduce((a, x) => a + x.power, 0) / first.length,
    );
    expect(rows[0]?.averageHeartRate).toBe(130);
    expect(rows[1]?.averagePower).not.toBeNull();
    expect(rows[2]?.averagePower).toBeNull();
    expect(rows[2]?.averageHeartRate).toBeNull();
  });

  it("gives a finished Lap the time it took, a skipped one the time before the skip", () => {
    const { ride: r, run } = ride();
    run(70);
    r.skip();
    run(5);
    const rows = lapTable(r.state);
    expect(rows[0]?.elapsedSeconds).toBe(60);
    expect(rows[1]?.elapsedSeconds).toBeLessThan(rows[1]?.durationSeconds ?? 0);
    expect(rows[1]?.status).toBe("completed");
    expect(rows[3]?.elapsedSeconds).toBeNull();
  });

  it("leaves heart rate empty where the strap gave no readings", () => {
    const { ride: r, run } = ride(false);
    run(70);
    const rows = lapTable(r.state);
    expect(rows[0]?.averagePower).not.toBeNull();
    expect(rows[0]?.averageHeartRate).toBeNull();
  });

  it("reflects an Intensity Adjustment in remaining targets", () => {
    const { ride: r } = ride();
    for (let i = 0; i < 10; i++) r.adjust(1);
    const rows = lapTable(r.state);
    expect(rows[1]).toMatchObject({
      targetFromWatts: 220,
      targetFromPercent: 110,
    });
    expect(rows[2]).toMatchObject({
      targetFromWatts: 165,
      targetFromPercent: 82.5,
    });
  });

  it("keeps the adjustment a completed row was ridden at", () => {
    const { ride: r, run } = ride();
    for (let i = 0; i < 10; i++) r.adjust(1);
    run(65);
    for (let i = 0; i < 10; i++) r.adjust(-1);
    const rows = lapTable(r.state);
    expect(rows[0]).toMatchObject({ status: "completed", targetToWatts: 220 });
    expect(rows[1]?.targetFromWatts).toBe(200);
  });

  it("flags a skipped Step and gives it no averages", () => {
    const { ride: r } = ride();
    r.skip();
    const rows = lapTable(r.state);
    expect(rows[0]).toMatchObject({
      status: "completed",
      skipped: true,
      averagePower: null,
    });
    expect(rows[1]?.status).toBe("current");
  });

  it("marks every row completed in cool-down and is the same after rebuilding from the Ride File", () => {
    const { ride: r, run, file } = ride();
    run(185);
    expect(lapTable(r.state).every((x) => x.status === "completed")).toBe(true);
    expect(lapTable(foldRideFile(file.lines()))).toEqual(lapTable(r.state));
  });

  it("gives each Lap the same average power as Analysis reports for that Lap", () => {
    const { ride: r, run, file } = ride();
    run(185);
    r.finish();
    const table = lapTable(r.state);
    const analysed = analyseRide(file.lines());
    expect(analysed.laps.length).toBeGreaterThan(0);
    for (const row of table) {
      const lap = analysed.laps.find((l) => l.stepIndex === row.stepIndex);
      expect(lap).toBeDefined();
      expect(row.averagePower).toBe(lap?.averagePower);
    }
  });
});
