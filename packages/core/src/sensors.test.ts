// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
// The heart-rate strap and power meter adapters pass one device-port contract
// (simulated devices and recorded-byte-fixture adapters), then Ride behaviour.
import { describe, expect, it } from "vitest";
import {
  connectHeartRateStrap,
  connectPowerMeter,
  type Device,
  foldRideFile,
  memoryRideFile,
  Ride,
  type SensorLink,
  simulatedHeartRateStrap,
  simulatedPowerMeter,
  simulatedTurbo,
} from "./index.js";

const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

interface Harness {
  device: Device;
  measure(value: number): void;
  read(): number | null;
  drop(): Promise<void>;
  reconnect(): Promise<void>;
}

// Recorded notifications: Heart Rate Measurement (flags 0x00: u8; 0x01: u16) and Cycling Power Measurement (flags u16, power s16).
const hrFixture = (bpm: number) => Uint8Array.from([0x00, bpm]);
const powerFixture = (watts: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt16(2, watts, true);
  return b;
};

function fixtureLink() {
  let notify: (d: Uint8Array) => void = () => {};
  let gone: () => void = () => {};
  let inRange = true;
  let release: () => void = () => {};
  const link: SensorLink = {
    name: "Fixture",
    subscribe: async (listener) => void (notify = listener),
    onDisconnect: (listener) => void (gone = listener),
    reconnect: async () => inRange,
    disconnect: () => {},
  };
  return {
    link,
    notify: (d: Uint8Array) => notify(d),
    wait: () => new Promise<void>((resolve) => (release = resolve)),
    async drop() {
      inRange = false;
      gone();
      await flush();
    },
    async back() {
      inRange = true;
      release();
      await flush();
    },
  };
}

async function adapter(kind: "hr" | "power"): Promise<Harness> {
  const f = fixtureLink();
  const connect = kind === "hr" ? connectHeartRateStrap : connectPowerMeter;
  const device = await connect(f.link, { wait: f.wait });
  return {
    device,
    measure: (v) => f.notify(kind === "hr" ? hrFixture(v) : powerFixture(v)),
    read: () =>
      kind === "hr" ? device.reading().heartRate : device.reading().power,
    drop: f.drop,
    reconnect: f.back,
  };
}

function simulated(kind: "hr" | "power"): Harness {
  const hr = simulatedHeartRateStrap(0);
  const pm = simulatedPowerMeter();
  const device = kind === "hr" ? hr : pm;
  return {
    device,
    measure: (v) => (kind === "hr" ? hr.setHeartRate(v) : pm.setPower(v)),
    read: () =>
      kind === "hr" ? device.reading().heartRate : device.reading().power,
    drop: async () => (kind === "hr" ? hr.drop() : pm.drop()),
    reconnect: async () => (kind === "hr" ? hr.reconnect() : pm.reconnect()),
  };
}

for (const kind of ["hr", "power"] as const) {
  for (const [name, make] of [
    ["simulated", async () => simulated(kind)],
    ["adapter", () => adapter(kind)],
  ] as const) {
    describe(`device port contract: ${name} ${kind === "hr" ? "heart-rate strap" : "power meter"}`, () => {
      it("is connected, named and reports its measurement", async () => {
        const h = await make();
        expect(h.device.connected).toBe(true);
        expect(h.device.name.length).toBeGreaterThan(0);
        h.measure(kind === "hr" ? 142 : 230);
        expect(h.read()).toBe(kind === "hr" ? 142 : 230);
      });

      it("reports a drop with no reading, and a return", async () => {
        const h = await make();
        const seen: boolean[] = [];
        const off = h.device.onConnectionChange((c) => seen.push(c));
        h.measure(150);
        await h.drop();
        expect(h.device.connected).toBe(false);
        expect(h.read()).toBeNull();
        await h.reconnect();
        expect(h.device.connected).toBe(true);
        expect(seen).toEqual([false, true]);
        off();
        await h.drop();
        expect(seen).toEqual([false, true]);
      });
    });
  }
}

describe("sensor protocols", () => {
  it("reads 8-bit and 16-bit heart rate and ignores malformed or zero notifications", async () => {
    const f = fixtureLink();
    const strap = await connectHeartRateStrap(f.link, { wait: f.wait });
    f.notify(Uint8Array.from([0x01, 0x2c, 0x01])); // 300 bpm, 16-bit
    expect(strap.reading().heartRate).toBe(300);
    f.notify(Uint8Array.from([0x01, 0x2c])); // truncated
    expect(strap.reading().heartRate).toBe(300);
    f.notify(Uint8Array.from([0x00, 0])); // no contact
    expect(strap.reading().heartRate).toBeNull();
  });
});

const WORKOUT = "-5m 100%";
function ride(options: { meter: boolean }) {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const strap = simulatedHeartRateStrap(130);
  const meter = options.meter ? simulatedPowerMeter(260) : null;
  const file = memoryRideFile();
  const started = Ride.start({
    name: "T",
    text: WORKOUT,
    ftp: 200,
    turbo,
    heartRateStrap: strap,
    powerMeter: meter,
    clock: { now: () => now },
    file,
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(200);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      started.ride.tick();
    }
  };
  return { ride: started.ride, turbo, strap, meter, file, run };
}

const samples = (file: { lines(): readonly string[] }) =>
  foldRideFile(file.lines()).samples;

describe("power source in a Ride", () => {
  it("uses the Turbo's power when no power meter is chosen", () => {
    const r = ride({ meter: false });
    r.run(1);
    r.ride.resume();
    r.run(3);
    expect(samples(r.file).length).toBeGreaterThan(0);
    expect(new Set(samples(r.file).map((s) => s.power))).toEqual(
      new Set([200]),
    );
  });

  it("records the power meter's power instead of the Turbo's when one is chosen", () => {
    const r = ride({ meter: true });
    r.run(3);
    expect(samples(r.file).length).toBeGreaterThan(0);
    expect(new Set(samples(r.file).map((s) => s.power))).toEqual(
      new Set([260]),
    );
  });

  it("falls back to the Turbo while the power meter is dropped", () => {
    const r = ride({ meter: true });
    r.run(2);
    r.meter!.drop();
    r.run(2);
    const powers = samples(r.file).map((s) => s.power);
    expect(powers).toContain(260);
    expect(powers.at(-1)).toBe(200);
  });
});

describe("heart-rate strap drop in a Ride", () => {
  it("does not Pause, leaves heart rate blank until it returns", () => {
    const r = ride({ meter: false });
    r.run(2);
    r.strap.drop();
    r.run(2);
    expect(r.ride.state.phase).toBe("riding");
    r.strap.reconnect();
    r.run(2);
    const hr = samples(r.file).map((s) => s.heartRate);
    expect(hr).toContain(null);
    expect(hr[0]).toBe(130);
    expect(hr.at(-1)).toBe(130);
  });
});

describe("pairing is per Ride and optional", () => {
  it("starts a Ride with only the Turbo", () => {
    const started = Ride.start({
      name: "T",
      text: WORKOUT,
      ftp: 200,
      turbo: simulatedTurbo(),
      heartRateStrap: null,
      clock: { now: () => 0 },
      file: memoryRideFile(),
    });
    expect(started.ok).toBe(true);
  });

  it("records in the Ride File whether a power meter was chosen", () => {
    expect(ride({ meter: true }).file.lines()[0]).toContain(
      '"powerMeter":true',
    );
    expect(ride({ meter: false }).file.lines()[0]).toContain(
      '"powerMeter":false',
    );
  });
});
