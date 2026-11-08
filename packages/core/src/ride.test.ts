// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// Behaviour tests for riding a Workout, driven through the core seam: Workout
// text and FTP in, Rider commands and device events through the simulated
// Turbo and heart-rate strap, an injected clock, and an in-memory Ride File.
import { describe, expect, it } from "vitest";
import {
  foldRideFile,
  LOW_DEFAULT_WATTS,
  MAX_INTENSITY_ADJUSTMENT,
  memoryRideFile,
  Ride,
  type RideEvent,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

// 2 minutes at 50%, then 1 minute at 100%, then a 1 minute ramp 100-200 W.
const WORKOUT = `Warmup
-2m 50%

Sets 2x
-30s 100%

-1m ramp 100-200w`;
const FTP = 200;

function setup(
  text = WORKOUT,
  options: { ftp?: number | null; strap?: boolean } = {},
) {
  const turbo = simulatedTurbo();
  const strap = options.strap === false ? null : simulatedHeartRateStrap(130);
  let now = 1_700_000_000_000;
  const clock = { now: () => now };
  const file = memoryRideFile();
  const result = Ride.start({
    name: "Test Workout",
    text,
    ftp: options.ftp === undefined ? FTP : options.ftp,
    turbo,
    heartRateStrap: strap,
    clock,
    file,
  });
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      if (result.ok) result.ride.tick();
    }
  };
  return { result, turbo, strap, file, run, wait: (ms: number) => (now += ms) };
}

function riding(text = WORKOUT, options: { strap?: boolean } = {}) {
  const s = setup(text, options);
  if (!s.result.ok) throw new Error(s.result.message);
  const ride = s.result.ride;
  s.turbo.setPedalling(true);
  s.run(1);
  expect(ride.state.phase).toBe("riding");
  return { ...s, ride };
}

const events = (lines: readonly string[]) =>
  lines.map((l) => JSON.parse(l) as RideEvent);
const types = (lines: readonly string[]) => events(lines).map((e) => e.type);

describe("starting a Ride", () => {
  it("starts Paused, waiting for the Rider to pedal, with the Turbo at the low default", () => {
    const { result, turbo, run } = setup();
    if (!result.ok) throw new Error(result.message);
    expect(result.ride.state.phase).toBe("waiting");
    run(30);
    expect(result.ride.state.phase).toBe("waiting");
    expect(result.ride.state.workoutSeconds).toBe(0);
    expect(result.ride.state.samples).toEqual([]);
    expect(new Set(turbo.commands)).toEqual(new Set([LOW_DEFAULT_WATTS]));
  });

  it("records the Workout as ridden, the FTP and the resolved watt targets", () => {
    const { file } = setup();
    const [start] = events(file.lines());
    expect(start).toMatchObject({
      type: "ride-start",
      name: "Test Workout",
      text: WORKOUT,
      ftp: FTP,
    });
    if (start?.type !== "ride-start")
      throw new Error("expected ride-start first");
    expect(start.steps.map((s) => s.target)).toEqual([
      { kind: "steady", value: 100, unit: "w" },
      { kind: "steady", value: 200, unit: "w" },
      { kind: "steady", value: 200, unit: "w" },
      { kind: "ramp", from: 100, to: 200, unit: "w" },
    ]);
  });

  it("starts the Workout clock when the Rider pedals above the threshold", () => {
    const { result, turbo, run, file } = setup();
    if (!result.ok) throw new Error(result.message);
    turbo.setPedalling(true);
    turbo.setPower(5);
    run(3);
    expect(result.ride.state.phase).toBe("waiting");
    turbo.setPower(null);
    run(1);
    expect(result.ride.state.phase).toBe("riding");
    expect(types(file.lines())).toEqual(["ride-start", "pedal"]);
    expect(turbo.commands.at(-1)).toBe(100);
  });

  it("refuses an invalid Workout so it never reaches the Turbo", () => {
    const { result, turbo, file } = setup("-10 fast");
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining("errors"),
    });
    expect(turbo.commands).toEqual([]);
    expect(file.lines()).toEqual([]);
  });

  it("refuses to start without an FTP", () => {
    const { result } = setup(WORKOUT, { ftp: null });
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining("FTP"),
    });
  });

  it("refuses to start with a Turbo that is not connected", () => {
    const turbo = simulatedTurbo();
    turbo.drop();
    const result = Ride.start({
      name: "x",
      text: WORKOUT,
      ftp: FTP,
      turbo,
      heartRateStrap: null,
      clock: { now: () => 0 },
      file: memoryRideFile(),
    });
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining("Turbo"),
    });
  });
});

describe("a clean Ride", () => {
  it("applies each Step's target, ramps smoothly, and records one sample a second", () => {
    const { ride, turbo, run } = riding();
    run(240);
    const targets = ride.state.samples.map((s) => s.target);
    expect(targets.slice(0, 120)).toEqual(Array(120).fill(100));
    expect(targets.slice(120, 180)).toEqual(Array(60).fill(200));
    // A ramp from 100 W to 200 W over 60 s, each second at its middle.
    expect(targets.slice(180, 240)).toEqual(
      Array.from({ length: 60 }, (_, s) =>
        Math.round(100 + (100 * (s + 0.5)) / 60),
      ),
    );
    expect(turbo.commands).toEqual([
      LOW_DEFAULT_WATTS,
      ...dedupe(targets),
      LOW_DEFAULT_WATTS,
    ]);
    expect(ride.state.samples.map((s) => s.workoutSecond)).toEqual(
      Array.from({ length: 240 }, (_, i) => i),
    );
  });

  it("samples carry timestamp, power, heart rate, cadence and target", () => {
    const { ride, run } = riding();
    run(1);
    expect(ride.state.samples[0]).toEqual({
      ts: expect.any(Number),
      workoutSecond: 0,
      power: 100,
      heartRate: 130,
      cadence: 90,
      target: 100,
      adjustment: 0,
      speed: expect.any(Number),
      distance: expect.any(Number),
    });
  });

  it("leaves heart rate blank without a strap", () => {
    const { ride, run } = riding(WORKOUT, { strap: false });
    run(3);
    expect(ride.state.samples.map((s) => s.heartRate)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("makes every Step a Lap, then keeps recording at low resistance in cool-down until Finish", () => {
    const { ride, turbo, run, file } = riding();
    run(240 + 20);
    expect(ride.state.phase).toBe("cooldown");
    expect(turbo.commands.at(-1)).toBe(LOW_DEFAULT_WATTS);
    expect(ride.state.samples).toHaveLength(260);
    expect(ride.state.samples.slice(240).map((s) => s.target)).toEqual(
      Array(20).fill(LOW_DEFAULT_WATTS),
    );
    expect(ride.finish()).toEqual({ ok: true });
    expect(ride.state.phase).toBe("finished");
    expect(
      ride.state.laps.map((l) => [
        l.kind,
        l.stepIndex,
        l.startSecond,
        l.endSecond,
        l.sampleCount,
        l.skipped,
      ]),
    ).toEqual([
      ["step", 0, 0, 120, 120, false],
      ["step", 1, 120, 150, 30, false],
      ["step", 2, 150, 180, 30, false],
      ["step", 3, 180, 240, 60, false],
      ["cooldown", null, 240, 260, 20, false],
    ]);
    expect(types(file.lines()).at(-1)).toBe("finish");
    run(10);
    expect(ride.state.samples).toHaveLength(260);
  });

  it("is the fold of its Ride File: rebuilding from the file gives the same state", () => {
    const { ride, run, file, turbo, strap } = riding();
    turbo.setNoise(0.1);
    run(100);
    ride.adjust(1);
    ride.lap();
    run(30);
    ride.pause();
    run(10);
    ride.resume();
    ride.skip();
    strap?.drop();
    run(50);
    strap?.reconnect();
    run(80);
    ride.finish();
    expect(foldRideFile(file.lines())).toEqual(ride.state);
  });
});

describe("Pause and Resume", () => {
  it("stops recording and drops to the low default while Paused; Resume is manual", () => {
    const { ride, turbo, run, wait, file } = riding();
    run(10);
    expect(ride.pause()).toEqual({ ok: true });
    const commandsAtPause = turbo.commands.length;
    run(30);
    wait(500);
    expect(ride.state.phase).toBe("paused");
    expect(ride.state.samples).toHaveLength(10);
    expect(turbo.commands.slice(commandsAtPause - 1)).toEqual([
      LOW_DEFAULT_WATTS,
    ]);
    expect(ride.resume()).toEqual({ ok: true });
    expect(turbo.commands.at(-1)).toBe(100);
    run(5);
    expect(ride.state.samples.map((s) => s.workoutSecond).slice(-6)).toEqual([
      9, 10, 11, 12, 13, 14,
    ]);
    expect(ride.state.pauses).toEqual([
      {
        from: expect.any(Number),
        to: expect.any(Number),
        reason: "rider",
        workoutSecond: 10,
      },
    ]);
    const gap = ride.state.pauses[0]!;
    expect(gap.to! - gap.from).toBe(30_500);
    expect(types(file.lines())).toContain("pause");
  });

  it("never applies resistance while Paused, even if the Rider adjusts intensity", () => {
    const { ride, turbo, run } = riding();
    run(5);
    ride.pause();
    const before = turbo.commands.length;
    for (let i = 0; i < 10; i++) ride.adjust(1);
    run(20);
    expect(turbo.commands.slice(before)).toEqual([]);
    expect(turbo.commands.at(-1)).toBe(LOW_DEFAULT_WATTS);
  });

  it("a Turbo drop auto-Pauses the Ride and the Rider Resumes after it returns", () => {
    const { ride, turbo, run, file } = riding();
    run(10);
    turbo.drop();
    expect(ride.state.phase).toBe("paused");
    expect(ride.state.pauseReason).toBe("turbo-disconnected");
    expect(ride.resume()).toEqual({
      ok: false,
      message: expect.stringContaining("Turbo"),
    });
    run(10);
    turbo.reconnect();
    expect(ride.state.phase).toBe("paused");
    expect(turbo.commands.at(-1)).toBe(LOW_DEFAULT_WATTS);
    expect(ride.resume()).toEqual({ ok: true });
    expect(types(file.lines()).slice(-4)).toEqual([
      "turbo-drop",
      "pause",
      "turbo-return",
      "resume",
    ]);
  });

  it("a heart-rate strap drop does not Pause and leaves heart rate blank until it returns", () => {
    const { ride, strap, run } = riding();
    run(2);
    strap!.drop();
    run(2);
    strap!.reconnect();
    run(2);
    expect(ride.state.phase).toBe("riding");
    expect(ride.state.samples.map((s) => s.heartRate)).toEqual([
      130,
      130,
      null,
      null,
      130,
      130,
    ]);
  });

  it("can Pause and Resume in cool-down", () => {
    const { ride, run } = riding();
    run(245);
    expect(ride.pause()).toEqual({ ok: true });
    run(5);
    expect(ride.resume()).toEqual({ ok: true });
    expect(ride.state.phase).toBe("cooldown");
  });
});

describe("Intensity Adjustment", () => {
  it("scales the remaining targets in 1% steps and logs each one", () => {
    const { ride, turbo, run, file } = riding();
    run(5);
    for (let i = 0; i < 10; i++) expect(ride.adjust(1)).toEqual({ ok: true });
    expect(turbo.commands.at(-1)).toBe(110);
    run(1);
    expect(ride.state.samples.at(-1)).toMatchObject({
      target: 110,
      adjustment: 10,
    });
    expect(types(file.lines()).filter((t) => t === "adjust")).toHaveLength(10);
  });

  it("refuses the 26th click either way", () => {
    const { ride } = riding();
    for (let i = 0; i < MAX_INTENSITY_ADJUSTMENT; i++)
      expect(ride.adjust(1).ok).toBe(true);
    expect(ride.adjust(1)).toEqual({
      ok: false,
      message: expect.stringContaining("25%"),
    });
    expect(ride.state.adjustment).toBe(25);
    for (let i = 0; i < 50; i++) ride.adjust(-1);
    expect(ride.state.adjustment).toBe(-25);
  });

  it("only accepts 1% steps", () => {
    const { ride } = riding();
    expect(ride.adjust(5).ok).toBe(false);
  });
});

describe("Skip and manual Laps", () => {
  it("skipping a Step flags its Lap and moves to the next Step", () => {
    const { ride, turbo, run } = riding();
    run(30);
    expect(ride.skip()).toEqual({ ok: true });
    expect(ride.state.workoutSeconds).toBe(120);
    expect(turbo.commands.at(-1)).toBe(200);
    run(10);
    expect(
      ride.state.laps.map((l) => [
        l.stepIndex,
        l.startSecond,
        l.endSecond,
        l.skipped,
      ]),
    ).toEqual([
      [0, 0, 30, true],
      [1, 120, null, false],
    ]);
  });

  it("skipping the last Step goes to cool-down", () => {
    const { ride, run } = riding();
    run(200);
    ride.skip();
    expect(ride.state.phase).toBe("cooldown");
    expect(ride.state.laps.at(-2)).toMatchObject({
      stepIndex: 3,
      skipped: true,
    });
    expect(ride.state.laps.at(-1)).toMatchObject({ kind: "cooldown" });
  });

  it("a manual Lap splits the current Step's Lap until the next Step", () => {
    const { ride, run } = riding();
    run(60);
    expect(ride.lap()).toEqual({ ok: true });
    run(70);
    expect(
      ride.state.laps.map((l) => [
        l.kind,
        l.stepIndex,
        l.startSecond,
        l.endSecond,
      ]),
    ).toEqual([
      ["step", 0, 0, 60],
      ["manual", 0, 60, 120],
      ["step", 1, 120, null],
    ]);
  });
});

describe("Finish and discard", () => {
  it("an early Finish keeps the Ride", () => {
    const { ride, run, file } = riding();
    run(30);
    expect(ride.finish()).toEqual({ ok: true });
    expect(ride.state.phase).toBe("finished");
    expect(ride.state.samples).toHaveLength(30);
    expect(file.lines().length).toBeGreaterThan(30);
  });

  it("discarding is separate from Finish and empties the Ride File", () => {
    const { ride, run, file, turbo } = riding();
    run(30);
    ride.discard();
    expect(file.lines()).toEqual([]);
    expect(ride.finish().ok).toBe(false);
    expect(turbo.commands.at(-1)).toBe(LOW_DEFAULT_WATTS);
  });
});

describe("illegal actions are refused with a clear message", () => {
  const refused = { ok: false, message: expect.any(String) };

  it("before pedalling: skip, lap, pause, resume and finish with nothing recorded", () => {
    const { result, file } = setup();
    if (!result.ok) throw new Error(result.message);
    const ride = result.ride;
    expect(ride.skip()).toEqual(refused);
    expect(ride.lap()).toEqual(refused);
    expect(ride.pause()).toEqual(refused);
    expect(ride.resume()).toEqual(refused);
    expect(ride.finish()).toEqual({
      ok: false,
      message: expect.stringContaining("Nothing recorded"),
    });
    expect(types(file.lines())).toEqual(["ride-start"]);
  });

  it("while Paused: pausing twice, skip and lap", () => {
    const { ride, run } = riding();
    run(5);
    ride.pause();
    expect(ride.pause()).toEqual({
      ok: false,
      message: expect.stringContaining("already Paused"),
    });
    expect(ride.skip()).toEqual(refused);
    expect(ride.lap()).toEqual(refused);
  });

  it("while riding: Resume when not Paused", () => {
    const { ride } = riding();
    expect(ride.resume()).toEqual(refused);
  });

  it("in cool-down: skip, lap and adjust", () => {
    const { ride, run } = riding();
    run(245);
    expect(ride.skip()).toEqual(refused);
    expect(ride.lap()).toEqual(refused);
    expect(ride.adjust(1)).toEqual(refused);
  });

  it("after Finish: everything", () => {
    const { ride, run, file } = riding();
    run(5);
    ride.finish();
    const lines = file.lines().length;
    for (const action of [
      ride.pause,
      ride.resume,
      ride.skip,
      ride.lap,
      ride.finish,
    ]) {
      expect(action.call(ride)).toEqual(refused);
    }
    expect(ride.adjust(1)).toEqual(refused);
    expect(file.lines()).toHaveLength(lines);
  });
});

describe("folding a Ride File", () => {
  it("a crash-recovery line leaves the Ride Paused with its devices needing re-pairing", () => {
    const { ride, run, file } = riding();
    run(30);
    const lines = [
      ...file.lines(),
      JSON.stringify({ type: "crash-recovery", ts: Date.now() }),
    ];
    const state = foldRideFile(lines);
    expect(state).toMatchObject({
      phase: "paused",
      pauseReason: "crash-recovery",
      turbo: "dropped",
      workoutSeconds: ride.state.workoutSeconds,
    });
  });
});

function dedupe(values: readonly number[]): number[] {
  return values.filter((v, i) => i === 0 || v !== values[i - 1]);
}
