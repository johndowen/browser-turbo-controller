import { describe, expect, it } from "vitest";
import type { Device, Turbo } from "./device.js";
import type {
  BluetoothPort,
  DeviceMemory,
  KnownDevice,
} from "./deviceSearch.js";
import { devices } from "./devices.js";
import { connectFtmsTurbo, type FtmsLink } from "./ftms.js";
import { memoryRideFile, Ride, type RideEvent } from "./index.js";
import { connectHeartRateStrap, type SensorLink } from "./sensors.js";

const settle = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

function strapLink(bpm: number) {
  let onDrop: () => void = () => {};
  return {
    link: {
      name: "Strap",
      subscribe: async (l: (d: Uint8Array) => void) =>
        l(Uint8Array.from([0, bpm])),
      onDisconnect: (l: () => void) => {
        onDrop = l;
      },
      reconnect: async (): Promise<boolean> => false,
      disconnect: () => {},
    } satisfies SensorLink,
    drop: () => onDrop(),
  };
}

function turboLink() {
  let onDrop: () => void = () => {};
  const targets: number[] = [];
  return {
    targets,
    link: {
      name: "Turbo",
      subscribeBikeData: async (l: (d: Uint8Array) => void) =>
        l(Uint8Array.from([0x44, 0, 0, 0, 180, 0, 100, 0])),
      writeControlPoint: async (r: Uint8Array) => {
        if (r[0] === 0x05) targets.push((r[1] ?? 0) | ((r[2] ?? 0) << 8));
        return Uint8Array.from([0x80, r[0] ?? 0, 1]);
      },
      onDisconnect: (l: () => void) => {
        onDrop = l;
      },
      reconnect: async () => false,
      disconnect: () => {},
    } satisfies FtmsLink,
    drop: () => onDrop(),
  };
}

function world() {
  const known = (id: string): KnownDevice => ({ id, name: id, lastUsed: 1 });
  const lists = {
    turbo: [known("t")],
    strap: [known("s")],
    meter: new Array<KnownDevice>(),
  };
  const memory: DeviceMemory = {
    list: (k) => lists[k],
    remember: () => {},
    forget: () => {},
    clear: () => {},
  };
  const calls: string[] = [];
  const queue = {
    turbo: new Array<() => Promise<Turbo>>(),
    strap: new Array<() => Promise<Device>>(),
  };
  const bluetooth: BluetoothPort = {
    permitted: async () => [
      { id: "t", name: "t" },
      { id: "s", name: "s" },
    ],
    pair: async () => {
      calls.push("pair");
      return { ok: false, message: "no" };
    },
    connectTurbo: async (id) => {
      calls.push(`turbo:${id}`);
      const next = queue.turbo.shift();
      if (!next) throw new Error("none");
      return next();
    },
    connectSensor: async (_k, id) => {
      calls.push(`strap:${id}`);
      const next = queue.strap.shift();
      if (!next) throw new Error("none");
      return next();
    },
    close: async () => {},
  };
  const d = devices({
    memory,
    bluetooth,
    timer: { now: () => 0, every: () => () => {} },
  });
  return { d, calls, queue };
}

const types = (file: { lines(): readonly string[] }) =>
  file.lines().map((l) => {
    const e: RideEvent = JSON.parse(l);
    return e.type;
  });

describe("1349 device handle", () => {
  it("1349-S1 a strap that gives up and is found again rejoins the Ride by itself", async () => {
    const { d, calls, queue } = world();
    const first = strapLink(100);
    const strap1 = await connectHeartRateStrap(first.link, {
      wait: async () => {},
      maxReconnectAttempts: 2,
    });
    d.pairSensor("strap", strap1);
    const second = strapLink(150);
    queue.strap.push(() =>
      connectHeartRateStrap(second.link, {
        wait: async () => {},
        maxReconnectAttempts: 2,
      }),
    );
    const handle = d.device("strap");
    const turbo = turboLink();
    const t = await connectFtmsTurbo(turbo.link, {
      wait: async () => {},
      maxReconnectAttempts: 2,
    });
    let now = 1_700_000_000_000;
    const file = memoryRideFile();
    const started = Ride.start({
      name: "x",
      text: "Warmup\n-2m 50%",
      ftp: 200,
      turbo: t,
      heartRateStrap: handle,
      clock: { now: () => now },
      file,
    });
    if (!started.ok) throw new Error(started.message);
    const ride = started.ride;
    expect(ride.state.heartRate).toBe("connected");
    first.drop();
    await settle();
    expect(types(file)).toContain("heart-rate-drop");
    d.start();
    await settle();
    expect(d.device("strap")).toBe(handle);
    expect(types(file)).toContain("heart-rate-return");
    expect(ride.state.heartRate).toBe("connected");
    now += 1000;
    expect(handle.reading().heartRate).toBe(150);
    expect(calls).not.toContain("pair");
  });

  it("1349-S2 a Turbo that gives up and is found again stays Paused and gets its target after Resume", async () => {
    const { d, queue } = world();
    const a = turboLink();
    d.pairTurbo(
      await connectFtmsTurbo(a.link, {
        wait: async () => {},
        maxReconnectAttempts: 2,
      }),
    );
    const b = turboLink();
    queue.turbo.push(() =>
      connectFtmsTurbo(b.link, {
        wait: async () => {},
        maxReconnectAttempts: 2,
      }),
    );
    const handle = d.device("turbo");
    let now = 1_700_000_000_000;
    const file = memoryRideFile();
    const started = Ride.start({
      name: "x",
      text: "Warmup\n-5m 50%",
      ftp: 200,
      turbo: handle,
      heartRateStrap: null,
      clock: { now: () => now },
      file,
    });
    if (!started.ok) throw new Error(started.message);
    const ride = started.ride;
    now += 1000;
    ride.tick();
    expect(ride.state.phase).toBe("riding");
    a.drop();
    await settle();
    d.start();
    await settle();
    expect(types(file)).toEqual(
      expect.arrayContaining(["turbo-drop", "turbo-return"]),
    );
    expect(ride.state.phase).toBe("paused");
    const before = a.targets.length;
    ride.resume();
    now += 1000;
    ride.tick();
    await settle();
    expect(b.targets.length).toBeGreaterThan(0);
    expect(a.targets.length).toBe(before);
  });

  it("1349-S3 the search opens no second connection while the link is retrying", async () => {
    const { d, calls } = world();
    let release: (v: boolean) => void = () => undefined;
    const s = strapLink(100);
    s.link.reconnect = () =>
      new Promise<boolean>((r) => {
        release = r;
      });
    d.pairSensor(
      "strap",
      await connectHeartRateStrap(s.link, {
        wait: async () => {},
        maxReconnectAttempts: 1,
      }),
    );
    s.drop();
    await settle();
    d.start();
    d.search();
    d.reconnect("strap");
    await settle();
    expect(calls.filter((c) => c === "strap:s")).toHaveLength(0);
    release(false);
    await settle();
    d.search();
    await settle();
    expect(calls.filter((c) => c === "strap:s")).toHaveLength(1);
  });
});
