// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
// Behaviour tests for Virtual Speed: the pure model, the Profile weight, what a
// Ride records, Resume continuing distance, and the FIT export.
import { Decoder, Stream } from "@garmin/fitsdk";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_RIDER_WEIGHT,
  exportFit,
  foldRideFile,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
  speedModel,
  virtualSpeed,
} from "./index.js";

const WORKOUT = `Warmup
-30s 50%

Sets 2x
-20s 100%
-40s 50%`;

describe("virtualSpeed", () => {
  const model = speedModel(75);
  it("is zero at zero power", () => expect(virtualSpeed(0, model)).toBe(0));
  it("gives a plausible flat-road speed at 200 W (about 30-36 km/h)", () => {
    const kmh = virtualSpeed(200, model) * 3.6;
    expect(kmh).toBeGreaterThan(30);
    expect(kmh).toBeLessThan(36);
  });
  it("rises with power and falls with weight", () => {
    expect(virtualSpeed(300, model)).toBeGreaterThan(virtualSpeed(200, model));
    expect(virtualSpeed(200, speedModel(100))).toBeLessThan(
      virtualSpeed(200, speedModel(60)),
    );
  });
});

describe("Rider weight in the profile", () => {
  const open = () => Library.open(memoryLibraryStore(), () => "id");
  it("has a default", async () =>
    expect((await open()).riderWeight).toBe(DEFAULT_RIDER_WEIGHT));
  it("is stored and survives reopening", async () => {
    const store = memoryLibraryStore();
    const library = await Library.open(store, () => "id");
    expect((await library.setRiderWeight(82.5)).ok).toBe(true);
    expect((await Library.open(store, () => "id")).riderWeight).toBe(82.5);
  });
  it.each([0, -3, 10, 500, Number.NaN])(
    "refuses a weight of %s",
    async (kg) => {
      const library = await open();
      expect((await library.setRiderWeight(kg)).ok).toBe(false);
      expect(library.riderWeight).toBe(DEFAULT_RIDER_WEIGHT);
    },
  );
});

function setup(riderWeight?: number) {
  const store = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const clock = { now: () => now };
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "W",
    text: WORKOUT,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    ...(riderWeight === undefined ? {} : { riderWeight }),
    clock,
    file: store.file("r"),
  });
  if (!started.ok) throw new Error(started.message);
  const run = (ride: Ride, n: number) => {
    for (let i = 0; i < n; i++) {
      now += 1000;
      ride.tick();
    }
  };
  return {
    store,
    clock,
    turbo,
    ride: started.ride,
    run,
    advance: (ms: number) => void (now += ms),
  };
}

describe("a Ride records Virtual Speed and distance", () => {
  it("records non-zero speed and increasing distance, and zero power gives zero speed", () => {
    const { ride, turbo, run } = setup();
    turbo.setPedalling(true);
    turbo.setPower(150);
    ride.tick();
    run(ride, 10);
    turbo.setPower(0);
    run(ride, 5);
    const { samples } = ride.state;
    expect(samples[0]!.speed).toBeGreaterThan(0);
    for (let i = 1; i < 10; i++)
      expect(samples[i]!.distance!).toBeGreaterThan(samples[i - 1]!.distance!);
    const stopped = samples.slice(-3);
    expect(stopped.every((s) => s.speed === 0)).toBe(true);
    expect(stopped[2]!.distance).toBe(stopped[0]!.distance);
    expect(ride.state.distance).toBe(samples[samples.length - 1]!.distance);
  });

  it("records the model parameters in effect in the Ride File", async () => {
    const { store } = setup(90);
    expect(foldRideFile(await store.read("r")).speedModel?.riderWeight).toBe(
      90,
    );
  });

  it("still opens an old Ride File without model or speed", async () => {
    const { ride, turbo, run, store } = setup();
    turbo.setPedalling(true);
    turbo.setPower(150);
    ride.tick();
    run(ride, 3);
    const stripped = (await store.read("r")).map((l) => {
      const e = JSON.parse(l) as Record<string, unknown>;
      delete e.speedModel;
      delete e.speed;
      delete e.distance;
      return JSON.stringify(e);
    });
    const state = foldRideFile(stripped);
    expect(state.samples).toHaveLength(3);
    expect(state.speedModel).toBeNull();
    expect(state.samples[0]!.speed).toBeNull();
    expect(state.distance).toBe(0);
  });

  it("Resume continues distance from where the surviving Ride File ended", async () => {
    const { ride, turbo, run, store, clock, advance } = setup();
    turbo.setPedalling(true);
    turbo.setPower(150);
    ride.tick();
    run(ride, 20);
    const before = ride.state.distance;
    expect(before).toBeGreaterThan(0);
    advance(30_000);
    const recovered = Ride.recover({
      file: store.file("r", await store.read("r")),
      clock,
    });
    if (!recovered.ok) throw new Error(recovered.message);
    expect(recovered.ride.state.distance).toBe(before);
    recovered.ride.pairTurbo(turbo);
    recovered.ride.resume();
    run(recovered.ride, 5);
    const { samples } = recovered.ride.state;
    expect(samples[20]!.distance!).toBeGreaterThan(before);
    expect(samples[20]!.distance! - before).toBeLessThan(10);
  });
});

describe("FIT export carries speed and distance", () => {
  it("has speed and distance on each record and total distance on lap and session", async () => {
    const { ride, turbo, run, store } = setup();
    turbo.setPedalling(true);
    turbo.setPower(150);
    ride.tick();
    run(ride, 100);
    ride.finish();
    const decoder = new Decoder(
      Stream.fromByteArray(Array.from(exportFit(await store.read("r")))),
    );
    const { messages, errors } = decoder.read();
    expect(errors).toEqual([]);
    const state = ride.state;
    messages.recordMesgs!.forEach((r, i) => {
      expect(r.speed).toBeCloseTo(state.samples[i]!.speed!, 2);
      expect(r.distance).toBeCloseTo(state.samples[i]!.distance!, 1);
    });
    expect(messages.sessionMesgs![0]!.totalDistance).toBeCloseTo(
      state.distance,
      1,
    );
    const lapTotal = messages.lapMesgs!.reduce(
      (sum, l) => sum + (l.totalDistance as number),
      0,
    );
    expect(lapTotal).toBeCloseTo(state.distance, 0);
  });
});
