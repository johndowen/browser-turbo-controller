// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// Behaviour tests for Ride timing under browser throttling. An injected clock
// lets ticks arrive late, bunched or not at all; the Workout clock, the Step
// boundaries and the one-sample-per-second Ride File must not care.
import { describe, expect, it } from "vitest";
import {
  focusWarning,
  memoryRideFile,
  Ride,
  type RideEvent,
  type RidePhase,
  screenWakeLock,
  simulatedTurbo,
  type WakeLockPort,
  wantsWakeLock,
} from "./index.js";

// 2 minutes at 100 W, then 30 s at 200 W.
const WORKOUT = `Warmup
-2m 50%

Sets
-30s 100%`;
const FTP = 200;
const START = 1_700_000_000_000;

function pedalling() {
  const turbo = simulatedTurbo();
  let now = START;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "Timing",
    text: WORKOUT,
    ftp: FTP,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  const ride = result.ride;
  turbo.setPedalling(true);
  now += 1000;
  ride.tick();
  expect(ride.state.phase).toBe("riding");
  const pedalAt = now;
  return {
    ride,
    turbo,
    file,
    pedalAt,
    /** Moves the clock without ticking, as a throttled tab does. */
    wait: (ms: number) => (now += ms),
    tickAfter: (ms: number) => {
      now += ms;
      ride.tick();
    },
  };
}

const samples = (lines: readonly string[]) =>
  lines
    .map((l) => JSON.parse(l) as RideEvent)
    .filter(
      (e): e is Extract<RideEvent, { type: "sample" }> => e.type === "sample",
    );

describe("the Workout clock comes from timestamps, not ticks", () => {
  it("a late tick records every second it missed, one sample per second of Workout time", () => {
    const { ride, file, pedalAt, tickAfter } = pedalling();
    tickAfter(5_500);
    expect(ride.state.workoutSeconds).toBe(5);
    expect(samples(file.lines()).map((s) => s.ts - pedalAt)).toEqual([
      1000, 2000, 3000, 4000, 5000,
    ]);
    tickAfter(500);
    expect(ride.state.workoutSeconds).toBe(6);
  });

  it("extra ticks within the same second record nothing", () => {
    const { ride, tickAfter } = pedalling();
    for (let i = 0; i < 40; i++) tickAfter(100);
    expect(ride.state.workoutSeconds).toBe(4);
  });

  it("a long stall that crosses a Step boundary keeps the boundary at the right second", () => {
    const { ride, turbo, tickAfter } = pedalling();
    tickAfter(125_000);
    expect(ride.state.workoutSeconds).toBe(125);
    const targets = ride.state.samples.map((s) => s.target);
    expect(targets.slice(0, 120).every((t) => t === 100)).toBe(true);
    expect(targets.slice(120).every((t) => t === 200)).toBe(true);
    expect(ride.state.laps.map((l) => [l.stepIndex, l.sampleCount])).toEqual([
      [0, 120],
      [1, 5],
    ]);
    expect(turbo.commands.at(-1)).toBe(200);
  });

  it("irregular ticks give the same Ride as regular ones", () => {
    const regular = pedalling();
    for (let i = 0; i < 160; i++) regular.tickAfter(1000);

    const jittery = pedalling();
    const gaps = [300, 2700, 1000, 50, 4950, 1200, 800, 3000, 19_000];
    let elapsed = 0;
    for (let i = 0; elapsed < 160_000; i++) {
      const gap = Math.min(gaps[i % gaps.length]!, 160_000 - elapsed);
      elapsed += gap;
      jittery.tickAfter(gap);
    }

    const shape = (r: Ride) =>
      r.state.samples.map((s) => [
        s.ts - r.state.samples[0]!.ts,
        s.workoutSecond,
        s.target,
      ]);
    expect(shape(jittery.ride)).toEqual(shape(regular.ride));
    expect(jittery.ride.state.phase).toBe("cooldown");
    expect(jittery.ride.state.cooldownSeconds).toBe(
      regular.ride.state.cooldownSeconds,
    );
  });

  it("a Rider action between late ticks first brings the Workout clock up to date", () => {
    const { ride, wait, tickAfter } = pedalling();
    wait(10_400);
    expect(ride.pause()).toEqual({ ok: true });
    expect(ride.state.workoutSeconds).toBe(10);
    wait(30_000);
    ride.resume();
    tickAfter(2_000);
    expect(ride.state.samples.map((s) => s.workoutSecond).slice(-3)).toEqual([
      9, 10, 11,
    ]);
  });

  it("a skip pressed during a stall applies at the second it was pressed", () => {
    const { ride, wait, tickAfter } = pedalling();
    wait(30_000);
    ride.skip();
    expect(ride.state.laps[0]).toMatchObject({
      sampleCount: 30,
      skipped: true,
    });
    tickAfter(1_000);
    expect(ride.state.samples.at(-1)).toMatchObject({
      workoutSecond: 120,
      target: 200,
    });
  });

  it("time spent Paused records nothing, however the ticks arrive", () => {
    const { ride, tickAfter } = pedalling();
    tickAfter(3_000);
    ride.pause();
    tickAfter(60_000);
    expect(ride.state.workoutSeconds).toBe(3);
  });
});

describe("the screen wake lock", () => {
  function fakePort(options: { fail?: boolean } = {}) {
    const log: string[] = [];
    let latest: { released: boolean; release(): Promise<void> } | null = null;
    const port: WakeLockPort = {
      async request() {
        log.push("request");
        if (options.fail) throw new Error("NotAllowedError");
        const sentinel = {
          released: false,
          async release() {
            sentinel.released = true;
            log.push("release");
          },
        };
        latest = sentinel;
        return sentinel;
      },
    };
    return { port, log, browserReleases: () => latest?.release() };
  }
  const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  it("is wanted from Ride start while the Ride runs, and not while Paused or after Finish", () => {
    const wanted: Record<RidePhase, boolean> = {
      waiting: true,
      riding: true,
      cooldown: true,
      paused: false,
      finished: false,
    };
    for (const [phase, expected] of Object.entries(wanted))
      expect(wantsWakeLock(phase as RidePhase)).toBe(expected);
    expect(wantsWakeLock(null)).toBe(false);
  });

  it("is requested once when wanted and released when no longer wanted", async () => {
    const { port, log } = fakePort();
    const lock = screenWakeLock(port, () => {});
    lock.update(true);
    lock.update(true);
    await settle();
    expect(lock.held).toBe(true);
    lock.update(false);
    await settle();
    expect(log).toEqual(["request", "release"]);
    expect(lock.held).toBe(false);
  });

  it("releases a lock that arrives after it stopped being wanted", async () => {
    const { port, log } = fakePort();
    const lock = screenWakeLock(port, () => {});
    lock.update(true);
    lock.update(false);
    await settle();
    expect(log).toEqual(["request", "release"]);
    expect(lock.held).toBe(false);
  });

  it("is requested again after the browser released it, such as when the tab was hidden", async () => {
    const { port, log, browserReleases } = fakePort();
    const lock = screenWakeLock(port, () => {});
    lock.update(true);
    await settle();
    await browserReleases();
    lock.update(true);
    await settle();
    expect(log).toEqual(["request", "release", "request"]);
    expect(lock.held).toBe(true);
  });

  it("a failed request is reported and does not block the Ride", async () => {
    const { port } = fakePort({ fail: true });
    const errors: string[] = [];
    const lock = screenWakeLock(port, (message) => errors.push(message));
    const { ride, tickAfter } = pedalling();
    lock.update(wantsWakeLock(ride.state.phase));
    await settle();
    tickAfter(5_000);
    expect(ride.state.workoutSeconds).toBe(5);
    expect(lock.held).toBe(false);
    expect(errors).toHaveLength(1);
  });

  it("a browser without wake lock support is reported once and the Ride goes on", () => {
    const errors: string[] = [];
    const lock = screenWakeLock(null, (message) => errors.push(message));
    lock.update(true);
    lock.update(true);
    expect(errors).toHaveLength(1);
    expect(lock.held).toBe(false);
  });
});

describe("the background tab warning", () => {
  it("warns while a Ride is in progress and the tab is not in front, and clears on return", () => {
    for (const phase of ["waiting", "riding", "cooldown", "paused"] as const) {
      expect(focusWarning(phase, false)).toMatch(/background/);
      expect(focusWarning(phase, true)).toBeNull();
    }
  });

  it("does not warn when there is no Ride in progress", () => {
    expect(focusWarning(null, false)).toBeNull();
    expect(focusWarning("finished", false)).toBeNull();
  });
});
