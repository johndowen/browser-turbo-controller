import { describe, expect, it } from "vitest";
import {
  foldRideFile,
  heartRateHold,
  heartRateProblem,
  memoryRideFile,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const FTP = 200;
const THRESHOLD = 170;
const WORKOUT = "Base\n-20m Z2 HR\n-5m 60%";

function ride(
  text = WORKOUT,
  options: { strap?: boolean; threshold?: number | null } = {},
) {
  const turbo = simulatedTurbo();
  const strap = simulatedHeartRateStrap(130);
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "Hold",
    text,
    ftp: FTP,
    thresholdHeartRate:
      options.threshold === undefined ? THRESHOLD : options.threshold,
    turbo,
    heartRateStrap: options.strap === false ? null : strap,
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  const r = result.ride;
  turbo.setPedalling(true);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      r.tick();
    }
  };
  run(1);
  return { ride: r, turbo, strap, file, run };
}

describe("a Ride holding a Heart-rate Step", () => {
  it("starts at the Step's starting power and does not change it in the first 3 minutes", () => {
    const { ride: r, turbo, strap, run } = ride();
    strap.setHeartRate(170);
    run(178);
    expect(r.target).toBe(130);
    expect(turbo.commands.filter((c) => c !== 50)).toEqual([130]);
  });

  it("drops power by 2% of FTP when the 30-second average is above target, and rises when below", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(160);
    run(185);
    expect(r.target).toBe(126);
    strap.setHeartRate(120);
    run(90);
    expect(r.target).toBeGreaterThan(126);
  });

  it("holds power inside target plus or minus 2 bpm", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(147);
    run(400);
    expect(r.target).toBe(130);
  });

  it("changes power at most once in 30 seconds", () => {
    const { ride: r, strap, file, run } = ride();
    strap.setHeartRate(160);
    run(400);
    const holds = file
      .lines()
      .map((l) => JSON.parse(l))
      .filter((e) => e.type === "hold");
    for (let i = 1; i < holds.length; i++)
      expect(holds[i].ts - holds[i - 1].ts).toBeGreaterThanOrEqual(30_000);
    expect(r.target).toBeLessThan(130);
  });

  it("lowers power below 75% of the starting power while heart rate stays above target, with no lowest-power message", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(170);
    run(900);
    expect(r.target).toBeLessThan(97);
    expect(heartRateHold(r.state)?.limit).toBeNull();
    expect(r.state.phase).toBe("riding");
  });

  it("raises power up to 120% of FTP while heart rate stays below target, and no further", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(100);
    run(1100);
    expect(r.target).toBe(240);
    expect(heartRateHold(r.state)?.limit).toBe("highest");
    expect(heartRateHold(r.state)?.ceilingWatts).toBe(240);
    expect(r.state.phase).toBe("riding");
  });

  it("raises power above 125% of the original starting power after the target is moved up", () => {
    const { ride: r, strap, run } = ride();
    for (let i = 0; i < 20; i++) r.adjust(1);
    strap.setHeartRate(100);
    run(1100);
    expect(r.target).toBe(240);
  });

  it("a Ride Resumed after a crash at the ceiling is still held at the ceiling", () => {
    const { ride: r, strap, file, run } = ride();
    strap.setHeartRate(100);
    run(1100);
    expect(r.target).toBe(240);
    const back = Ride.recover({
      file,
      clock: { now: () => 1_700_009_000_000 },
    });
    if (!back.ok) throw new Error(back.message);
    expect(heartRateHold(back.ride.state)?.limit).toBe("highest");
  });

  it("records the target heart rate and the power set on each sample, and folds older files", () => {
    const { ride: r, file, run } = ride();
    run(5);
    const last = r.state.samples.at(-1);
    expect(last?.targetHeartRate).toBe(145);
    expect(last?.powerSet).toBe(130);
    const lines = file.lines().filter((l) => !l.includes('"type":"hold"'));
    const older = lines.map((l) => {
      const e = JSON.parse(l);
      delete e.targetHeartRate;
      delete e.powerSet;
      return JSON.stringify(e);
    });
    const folded = foldRideFile(older);
    expect(folded.samples.length).toBeGreaterThan(0);
    expect(folded.samples[0]?.targetHeartRate).toBeNull();
    expect(folded.samples[0]?.powerSet).toBeNull();
  });

  it("Skip on a Heart-rate Step moves to the next Step at its own power", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(160);
    run(200);
    expect(r.skip().ok).toBe(true);
    run(1);
    expect(r.target).toBe(120);
    expect(heartRateHold(r.state)).toBeNull();
  });

  it("Lap on a Heart-rate Step ends the Lap and the Step carries on holding", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(160);
    run(200);
    const before = r.state.laps.length;
    expect(r.lap().ok).toBe(true);
    run(1);
    expect(r.state.laps.length).toBe(before + 1);
    expect(heartRateHold(r.state)).not.toBeNull();
  });

  it("a reading under 40 bpm holds power and says readings are lost; adjusting resumes after good readings", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(160);
    run(185);
    const held = r.target;
    strap.setHeartRate(35);
    run(120);
    expect(r.target).toBe(held);
    expect(heartRateProblem(r.state)).toBe("lost");
    strap.setHeartRate(160);
    run(60);
    expect(heartRateProblem(r.state)).toBeNull();
    expect(r.target).toBeLessThan(held);
    expect(r.state.phase).toBe("riding");
  });

  it("a jump of more than 20 bpm in a second is a lost reading", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(145);
    run(10);
    strap.setHeartRate(170);
    run(1);
    expect(heartRateProblem(r.state)).toBe("lost");
    run(1);
    expect(heartRateProblem(r.state)).toBeNull();
  });

  it("a dropped strap holds power, says readings are lost and never Pauses the Ride", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(160);
    run(185);
    const held = r.target;
    strap.drop();
    run(200);
    expect(r.target).toBe(held);
    expect(heartRateProblem(r.state)).toBe("lost");
    expect(r.state.phase).toBe("riding");
  });

  it("no strap at the start rides the starting power for the whole Step and says why", () => {
    const { ride: r, run } = ride(WORKOUT, { strap: false });
    run(400);
    expect(r.target).toBe(130);
    expect(heartRateProblem(r.state)).toBe("no-strap");
  });

  it("a zone target with no Threshold Heart Rate rides the starting power and says why", () => {
    const { ride: r, strap, run } = ride(WORKOUT, { threshold: null });
    strap.setHeartRate(170);
    run(400);
    expect(r.target).toBe(130);
    expect(heartRateProblem(r.state)).toBe("no-threshold");
  });

  it("a bpm target with no Threshold Heart Rate still holds", () => {
    const {
      ride: r,
      strap,
      run,
    } = ride("Base\n-20m 145bpm\n-5m 60%", {
      threshold: null,
    });
    strap.setHeartRate(165);
    run(220);
    expect(heartRateProblem(r.state)).toBeNull();
    expect(r.target).toBeLessThan(130);
  });

  it("a strap connecting mid-Ride starts the hold", () => {
    const { ride: r, strap, run } = ride(WORKOUT, { strap: false });
    run(250);
    strap.setHeartRate(165);
    expect(r.pairHeartRateStrap(strap).ok).toBe(true);
    run(100);
    expect(heartRateProblem(r.state)).toBeNull();
    expect(r.target).toBeLessThan(130);
  });

  it("after Pause and ride on, a Heart-rate Step continues at the power it had reached", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(160);
    run(215);
    const reached = r.target;
    expect(reached).toBeLessThan(130);
    expect(r.pause()).toEqual({ ok: true });
    expect(r.resume()).toEqual({ ok: true });
    run(1);
    expect(r.target).toBe(reached);
  });

  it("after Pause and ride on, power does not change for the next 3 minutes", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(160);
    run(215);
    const reached = r.target;
    r.pause();
    r.resume();
    run(170);
    expect(r.target).toBe(reached);
    run(40);
    expect(r.target).toBeLessThan(reached);
  });

  it("a Ride File cut off mid-Heart-rate Step folds back to the power reached", () => {
    const { ride: r, strap, file, run } = ride();
    strap.setHeartRate(160);
    run(215);
    const folded = foldRideFile(file.lines());
    expect(folded.hold?.offsetWatts).toBe(r.target - 130);
  });

  it("a Ride File cut off mid-Heart-rate Step folds back to its Heart-rate Adjustment", () => {
    const { ride: r, file, run } = ride();
    run(10);
    r.adjust(1);
    r.adjust(1);
    const folded = foldRideFile(file.lines());
    expect(heartRateHold(folded)?.adjustmentBpm).toBe(2);
  });

  it("a Resumed Ride with a Heart-rate Step starts Paused", () => {
    const { file, run } = ride();
    run(10);
    const back = Ride.recover({
      file,
      clock: { now: () => 1_700_000_100_000 },
    });
    if (!back.ok) throw new Error(back.message);
    expect(back.ride.state.phase).toBe("paused");
  });

  it("riding on after Resume holds from the power reached with a fresh 3-minute wait", () => {
    const { ride: r, strap, file, run } = ride();
    strap.setHeartRate(160);
    run(215);
    const reached = r.target;
    let now = 1_700_000_500_000;
    const turbo = simulatedTurbo();
    const back = Ride.recover({ file, clock: { now: () => now } });
    if (!back.ok) throw new Error(back.message);
    const again = back.ride;
    expect(again.pairTurbo(turbo).ok).toBe(true);
    expect(again.pairHeartRateStrap(simulatedHeartRateStrap(160)).ok).toBe(
      true,
    );
    expect(again.resume()).toEqual({ ok: true });
    turbo.setPedalling(true);
    const go = (n: number) => {
      for (let i = 0; i < n; i++) {
        now += 1000;
        again.tick();
      }
    };
    go(5);
    expect(again.target).toBe(reached);
    go(170);
    expect(again.target).toBe(reached);
    go(40);
    expect(again.target).toBeLessThan(reached);
  });
});
