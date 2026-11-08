// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// Behaviour tests for crash-safe Ride Files and Resume. A crash is simulated by
// throwing away every in-memory object (the Ride, its devices, its file handle)
// and rebuilding from what the Ride File store holds.
import { describe, expect, it } from "vitest";
import {
  findInterruptedRide,
  LOW_DEFAULT_WATTS,
  memoryRideFileStore,
  Ride,
  type RideEvent,
  type RideFileStore,
  type RideState,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const WORKOUT = `Warmup
-2m 50%

Sets 2x
-30s 100%

-1m ramp 100-200w`;
const FTP = 200;

function setup() {
  const store = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const clock = { now: () => now };
  const turbo = simulatedTurbo();
  const strap = simulatedHeartRateStrap(130);
  const result = Ride.start({
    name: "Test Workout",
    text: WORKOUT,
    ftp: FTP,
    turbo,
    heartRateStrap: strap,
    clock,
    file: store.file("ride-1"),
  });
  if (!result.ok) throw new Error(result.message);
  const ride = result.ride;
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      ride.tick();
    }
  };
  return {
    store,
    clock,
    ride,
    turbo,
    strap,
    run,
    wait: (ms: number) => (now += ms),
  };
}

/** The parts of a Ride that must survive a crash unchanged. */
const ridden = (s: RideState) => ({
  name: s.name,
  text: s.text,
  ftp: s.ftp,
  workoutSeconds: s.workoutSeconds,
  cooldownSeconds: s.cooldownSeconds,
  pedalled: s.pedalled,
  adjustment: s.adjustment,
  samples: s.samples,
  laps: s.laps,
});

async function crashAndRecover(
  store: RideFileStore,
  clock: { now: () => number },
) {
  const found = await findInterruptedRide(store);
  if (!found) throw new Error("expected an interrupted Ride");
  const result = Ride.recover({
    file: store.file(found.id, found.lines),
    clock,
  });
  if (!result.ok) throw new Error(result.message);
  return { id: found.id, ride: result.ride };
}

const types = (lines: readonly string[]) =>
  lines.map((l) => (JSON.parse(l) as RideEvent).type);

describe("crash Resume", () => {
  it("rebuilds the Ride from the stored file exactly as it was before the crash", async () => {
    const { store, clock, ride, turbo, run } = setup();
    turbo.setPedalling(true);
    run(100);
    ride.adjust(1);
    ride.lap();
    run(30);
    const before = ridden(ride.state);

    const { id, ride: recovered } = await crashAndRecover(store, clock);
    expect(id).toBe("ride-1");
    expect(ridden(recovered.state)).toEqual(before);
  });

  it("comes back Paused, and the Turbo gets only the low default until the Rider Resumes", async () => {
    const { store, clock, turbo: oldTurbo, run, wait } = setup();
    oldTurbo.setPedalling(true);
    run(125); // pedal, then 124 seconds: into the 100% Step
    wait(60_000);

    const { ride } = await crashAndRecover(store, clock);
    expect(ride.state).toMatchObject({
      phase: "paused",
      pauseReason: "crash-recovery",
      turbo: "dropped",
    });

    const turbo = simulatedTurbo();
    turbo.setPedalling(true);
    expect(ride.pairTurbo(turbo)).toEqual({ ok: true });
    for (let i = 0; i < 20; i++) ride.tick();
    expect(turbo.commands).toEqual([LOW_DEFAULT_WATTS]);
    expect(ride.state.phase).toBe("paused");
    expect(ride.state.samples).toHaveLength(124);

    expect(ride.resume()).toEqual({ ok: true });
    expect(turbo.commands).toEqual([LOW_DEFAULT_WATTS, 200]);
  });

  it("refuses Resume until the Turbo is re-paired, with a clear message", async () => {
    const { store, clock, turbo, run } = setup();
    turbo.setPedalling(true);
    run(10);
    const { ride } = await crashAndRecover(store, clock);
    expect(ride.resume()).toEqual({
      ok: false,
      message: expect.stringMatching(/Turbo.*re-pair/i),
    });

    const disconnected = simulatedTurbo();
    disconnected.drop();
    expect(ride.pairTurbo(disconnected).ok).toBe(false);
    expect(ride.resume().ok).toBe(false);

    expect(ride.pairTurbo(simulatedTurbo())).toEqual({ ok: true });
    expect(ride.resume()).toEqual({ ok: true });
    expect(ride.state.phase).toBe("riding");
  });

  it("records the gap from the last line before the crash to the recovery, and keeps it after Resume", async () => {
    const { store, clock, turbo, run, wait } = setup();
    turbo.setPedalling(true);
    run(10);
    const lastLine = clock.now();
    wait(45_000);
    const { ride } = await crashAndRecover(store, clock);
    const recoveredAt = clock.now();
    expect(ride.state.pauses).toEqual([
      {
        from: lastLine,
        to: null,
        reason: "crash-recovery",
        workoutSecond: 9,
        recoveredAt,
      },
    ]);

    ride.pairTurbo(simulatedTurbo());
    wait(5_000);
    ride.resume();
    expect(ride.state.pauses[0]).toEqual({
      from: lastLine,
      to: recoveredAt + 5_000,
      reason: "crash-recovery",
      workoutSecond: 9,
      recoveredAt,
    });
    expect(types(await store.read("ride-1")).slice(-3)).toEqual([
      "crash-recovery",
      "turbo-return",
      "resume",
    ]);
  });

  it("re-pairing the heart-rate strap brings heart rate back; without it heart rate stays blank", async () => {
    const { store, clock, turbo, run, wait } = setup();
    turbo.setPedalling(true);
    run(5);
    const { ride } = await crashAndRecover(store, clock);
    const newTurbo = simulatedTurbo();
    newTurbo.setPedalling(true);
    ride.pairTurbo(newTurbo);
    ride.resume();
    const second = () => {
      wait(1000);
      ride.tick();
    };
    for (let i = 0; i < 2; i++) second();
    expect(ride.pairHeartRateStrap(simulatedHeartRateStrap(140))).toEqual({
      ok: true,
    });
    for (let i = 0; i < 2; i++) second();
    expect(ride.state.samples.map((s) => s.heartRate).slice(-4)).toEqual([
      null,
      null,
      140,
      140,
    ]);
  });

  it("a crash before pedalling resumes into waiting for the Rider to pedal", async () => {
    const { store, clock, run } = setup();
    run(20);
    const { ride } = await crashAndRecover(store, clock);
    const turbo = simulatedTurbo();
    ride.pairTurbo(turbo);
    expect(ride.resume()).toEqual({ ok: true });
    expect(ride.state.phase).toBe("waiting");
    expect(turbo.commands).toEqual([LOW_DEFAULT_WATTS]);
    turbo.setPedalling(true);
    ride.tick();
    expect(ride.state.phase).toBe("riding");
  });

  it("a crash during cool-down resumes into cool-down at the low default", async () => {
    const { store, clock, turbo: oldTurbo, run, wait } = setup();
    oldTurbo.setPedalling(true);
    run(250);
    const { ride } = await crashAndRecover(store, clock);
    const turbo = simulatedTurbo();
    turbo.setPedalling(true);
    ride.pairTurbo(turbo);
    ride.resume();
    expect(ride.state.phase).toBe("cooldown");
    wait(1000);
    ride.tick();
    expect(turbo.commands).toEqual([LOW_DEFAULT_WATTS]);
    expect(ride.state.cooldownSeconds).toBe(10);
  });

  it("a crash while Paused by the Rider keeps that pause and adds the crash gap", async () => {
    const { store, clock, ride: original, turbo, run, wait } = setup();
    turbo.setPedalling(true);
    run(10);
    original.pause();
    wait(30_000);
    const { ride } = await crashAndRecover(store, clock);
    expect(ride.state.pauses.map((g) => g.reason)).toEqual([
      "rider",
      "crash-recovery",
    ]);
    expect(ride.state.pauses[0]!.to).not.toBeNull();
  });

  it("a crash twice in a row gives one gap per crash", async () => {
    const { store, clock, turbo, run, wait } = setup();
    turbo.setPedalling(true);
    run(10);
    wait(10_000);
    await crashAndRecover(store, clock);
    wait(10_000);
    const { ride } = await crashAndRecover(store, clock);
    expect(ride.state.pauses.map((g) => g.reason)).toEqual([
      "crash-recovery",
      "crash-recovery",
    ]);
    expect(ride.state.pauses[1]!.from).toBe(ride.state.pauses[0]!.recoveredAt);
  });
});

describe("Ride File storage", () => {
  it("keeps every line as it is written, so a crash loses nothing appended", async () => {
    const { store, ride, turbo, run } = setup();
    turbo.setPedalling(true);
    run(15);
    ride.pause();
    expect(types(await store.read("ride-1"))).toEqual([
      "ride-start",
      "pedal",
      ...Array(14).fill("sample"),
      "pause",
    ]);
  });

  it("does not offer to Resume a finished Ride, and keeps finished Ride Files", async () => {
    const { store, ride, turbo, run } = setup();
    turbo.setPedalling(true);
    run(15);
    ride.finish();
    expect(await findInterruptedRide(store)).toBeNull();
    expect(await store.ids()).toEqual(["ride-1"]);
  });

  it("discarding a Ride deletes its Ride File from the store", async () => {
    const { store, ride, turbo, run } = setup();
    turbo.setPedalling(true);
    run(15);
    ride.discard();
    expect(await store.ids()).toEqual([]);
    expect(await findInterruptedRide(store)).toBeNull();
  });

  it("offers the most recently started interrupted Ride", async () => {
    const store = memoryRideFileStore();
    let now = 1_000;
    const clock = { now: () => now };
    for (const id of ["older", "newer"]) {
      now += 60_000;
      Ride.start({
        name: id,
        text: "-1m 50%",
        ftp: FTP,
        turbo: simulatedTurbo(),
        heartRateStrap: null,
        clock,
        file: store.file(id),
      });
    }
    expect((await findInterruptedRide(store))?.id).toBe("newer");
  });

  it("refuses to recover a finished or empty Ride File", async () => {
    const { store, clock, ride, turbo, run } = setup();
    turbo.setPedalling(true);
    run(5);
    ride.finish();
    expect(
      Ride.recover({
        file: store.file("ride-1", await store.read("ride-1")),
        clock,
      }),
    ).toEqual({
      ok: false,
      message: "This Ride is already finished.",
    });
    expect(Ride.recover({ file: store.file("empty"), clock }).ok).toBe(false);
  });
});
