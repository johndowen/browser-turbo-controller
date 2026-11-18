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
const WORKOUT = "Mix\n-2m 60%\n-12m 140bpm\n-2m 70%";

function rode() {
  const turbo = simulatedTurbo();
  const strap = simulatedHeartRateStrap(140);
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "HR",
    text: WORKOUT,
    ftp: FTP,
    turbo,
    heartRateStrap: strap,
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  const ride = result.ride;
  turbo.setPedalling(true);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      ride.tick();
    }
  };
  run(1);
  run(120);
  return { ride, strap, run, file };
}

const tableOf = (file: { lines(): readonly string[] }) =>
  lapTable(foldRideFile(file.lines()));

const hrLap = (file: { lines(): readonly string[] }) => tableOf(file)[1];

describe("Heart-rate Step Lap", () => {
  it("reports its target heart rate from a Ride File", () => {
    const { run, file } = rode();
    run(100);
    expect(hrLap(file)?.heartRateTarget).toEqual({
      plannedBpm: 140,
      finalBpm: 140,
    });
    expect(tableOf(file)[0]?.heartRateTarget).toBeNull();
  });

  it("reports the planned and final target, not the range, after a Heart-rate Adjustment", () => {
    const { ride, run, file } = rode();
    run(60);
    ride.adjust(1);
    ride.adjust(1);
    ride.adjust(-1);
    ride.adjust(-1);
    ride.adjust(-1);
    run(60);
    expect(hrLap(file)?.heartRateTarget).toEqual({
      plannedBpm: 140,
      finalBpm: 139,
    });
  });

  it("a heart-rate Lap never carries the range its target moved through", () => {
    const { ride, run, file } = rode();
    run(30);
    ride.adjust(1);
    ride.adjust(1);
    ride.adjust(1);
    run(10);
    for (let i = 0; i < 6; i++) ride.adjust(-1);
    run(30);
    const target = hrLap(file)?.heartRateTarget;
    expect(Object.keys(target ?? {}).sort()).toEqual([
      "finalBpm",
      "plannedBpm",
    ]);
    expect(target).toEqual({ plannedBpm: 140, finalBpm: 137 });
  });

  it("Analysis shows the same planned and final target as the Laps table", () => {
    const { ride, run, file } = rode();
    run(60);
    ride.adjust(1);
    ride.adjust(1);
    ride.adjust(-1);
    ride.adjust(-1);
    ride.adjust(-1);
    run(60);
    ride.finish();
    const analysed = analyseRide(file.lines()).laps.find(
      (l) => l.stepIndex === 1,
    );
    expect(analysed?.heartRateTarget).toEqual({
      plannedBpm: 140,
      finalBpm: 139,
    });
    expect(analysed?.heartRateTarget).toEqual(hrLap(file)?.heartRateTarget);
  });

  it("counts seconds within 2 bpm of the target in effect at that second", () => {
    const { ride, strap, run, file } = rode();
    run(30);
    strap.setHeartRate(142);
    run(30);
    strap.setHeartRate(143);
    run(30);
    ride.adjust(1);
    ride.adjust(1);
    run(30);
    const row = hrLap(file);
    expect(row?.secondsOnTarget).toBe(90);
    expect(row?.elapsedSeconds).toBe(120);
    expect(tableOf(file)[0]?.secondsOnTarget).toBeNull();
  });

  it("Analysis reports target and time on target for the Heart-rate Step Lap and power for others", () => {
    const { ride, strap, run, file } = rode();
    run(60);
    strap.setHeartRate(150);
    run(60);
    ride.finish();
    const a = analyseRide(file.lines());
    const hr = a.laps.find((l) => l.stepIndex === 1);
    expect(hr?.heartRateTarget).toEqual({ plannedBpm: 140, finalBpm: 140 });
    expect(hr?.secondsOnTarget).toBe(60);
    const power = a.laps.find((l) => l.stepIndex === 0);
    expect(power?.heartRateTarget).toBeNull();
    expect(power?.secondsOnTarget).toBeNull();
    expect(power?.targetAccuracy).not.toBeNull();
  });

  it("Load is calculated from recorded power", () => {
    const { ride, run, file } = rode();
    run(60);
    ride.finish();
    const state = foldRideFile(file.lines());
    const a = analyseRide(file.lines());
    expect(a.ridden?.durationSeconds).toBe(state.samples.length);
    expect(a.ridden?.load).toBeGreaterThan(0);
  });
});
