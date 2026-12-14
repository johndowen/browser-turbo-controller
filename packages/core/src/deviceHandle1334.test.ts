import { describe, expect, it } from "vitest";
import type { Reading, Turbo } from "./device.js";
import type { BluetoothPort, DeviceMemory } from "./deviceSearch.js";
import { devices } from "./devices.js";
import { memoryRideFile, Ride } from "./ride.js";

class Fake implements Turbo {
  name = "fake";
  connected = true;
  retrying = false;
  closed = false;
  targets: number[] = [];
  bpm: number;
  private conn = new Set<(c: boolean) => void>();
  private ret = new Set<(r: boolean) => void>();
  retryNowCalls = 0;
  pedals = false;
  constructor(bpm = 0, pedals = false) {
    this.bpm = bpm;
    this.pedals = pedals;
  }
  reading(): Reading {
    if (!this.connected) return { power: null, cadence: null, heartRate: null };
    return this.pedals
      ? { power: 150, cadence: 90, heartRate: null }
      : { power: null, cadence: null, heartRate: this.bpm };
  }
  onConnectionChange(l: (c: boolean) => void) {
    this.conn.add(l);
    return () => this.conn.delete(l);
  }
  onRetryingChange(l: (r: boolean) => void) {
    this.ret.add(l);
    return () => this.ret.delete(l);
  }
  retryNow() {
    this.retryNowCalls++;
  }
  setTargetPower(w: number) {
    this.targets.push(w);
  }
  close() {
    this.closed = true;
  }
  set(c: boolean) {
    this.connected = c;
    for (const l of [...this.conn]) l(c);
  }
  giveUp() {
    this.retrying = false;
    for (const l of [...this.ret]) l(false);
  }
  startRetry() {
    this.retrying = true;
    for (const l of [...this.ret]) l(true);
  }
}

function world(kind: "strap" | "turbo") {
  const made: Fake[] = [];
  const calls: string[] = [];
  const memory: DeviceMemory = {
    list: (k) => (k === kind ? [{ id: "dev", name: "dev", lastUsed: 1 }] : []),
    remember() {},
    forget() {},
    clear() {},
  };
  const next = async () => {
    const f = new Fake(made.length === 0 ? 120 : 130, kind === "turbo");
    made.push(f);
    return f;
  };
  const bluetooth: BluetoothPort = {
    permitted: async () => [{ id: "dev", name: "dev" }],
    connectSensor: async (_k: string, id: string) => {
      calls.push(id);
      return next();
    },
    connectTurbo: async (id: string) => {
      calls.push(id);
      return next();
    },
    close: async (id: string) => {
      calls.push(`close ${id}`);
    },
    pair: async () => ({ ok: false as const, message: "no" }),
  };
  let tick = () => {};
  const d = devices({
    memory,
    bluetooth,
    timer: {
      now: () => 0,
      every: (_ms, fn) => {
        tick = fn;
        return () => {};
      },
    },
  });
  const first = new Fake(120, kind === "turbo");
  if (kind === "turbo") d.pairTurbo(first);
  else d.pairSensor("strap", first);
  made.push(first);
  d.start();
  const settle = () =>
    (async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve();
    })();
  return { d, made, calls, tick: () => tick(), settle };
}

const startRide = (d: ReturnType<typeof devices>, kind: "strap" | "turbo") => {
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "t",
    text: "Main\n-10m 150w",
    ftp: 200,
    turbo: kind === "turbo" ? d.device("turbo") : new Fake(),
    heartRateStrap: kind === "strap" ? d.device("strap") : null,
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  return {
    ride: result.ride,
    file,
    advance: () => {
      now += 1000;
      result.ride.tick();
    },
  };
};
const types = (lines: readonly string[]) =>
  lines.map((l) => JSON.parse(l).type);

describe("1334-S1 a dropped strap rejoins the Ride by itself", () => {
  it("1334-S1 keeps the handle, records the return and reads the new connection", async () => {
    const w = world("strap");
    const handle = w.d.device("strap");
    const { ride, file, advance } = startRide(w.d, "strap");
    let trues = 0;
    handle.onConnectionChange((c) => c && trues++);
    w.made[0]?.set(false);
    expect(handle.connected).toBe(false);
    expect(types(file.lines())).toContain("heart-rate-drop");
    w.made[0]?.giveUp();
    w.tick();
    await w.settle();
    expect(w.d.device("strap")).toBe(handle);
    expect(trues).toBe(1);
    expect(
      types(file.lines())
        .filter((t) => t.startsWith("heart-rate"))
        .at(-1),
    ).toBe("heart-rate-return");
    expect(ride.state.heartRate).toBe("connected");
    advance();
    expect(handle.reading().heartRate).toBe(130);
    expect(w.made[0]?.closed).toBe(true);
    const before = file.lines().length;
    w.made[0]?.set(true);
    expect(trues).toBe(1);
    expect(file.lines().length).toBe(before);
  });
});

describe("1334-S2 a dropped Turbo rejoins the Ride and stays Paused", () => {
  it("1334-S2 returns, waits for Resume, then sends the target to the new connection", async () => {
    const w = world("turbo");
    const { ride, file, advance } = startRide(w.d, "turbo");
    advance();
    advance();
    expect(ride.state.phase).toBe("riding");
    w.made[0]?.set(false);
    expect(types(file.lines())).toContain("turbo-drop");
    w.made[0]?.giveUp();
    w.tick();
    await w.settle();
    expect(types(file.lines()).at(-1)).toBe("turbo-return");
    expect(ride.state.turbo).toBe("connected");
    expect(ride.state.phase).toBe("paused");
    const sent = w.made[0]?.targets.length;
    ride.resume();
    expect(ride.state.phase).not.toBe("paused");
    expect(w.made[1]?.targets.at(-1)).toBe(150);
    expect(w.made[0]?.targets.length).toBe(sent);
  });
});

describe("1334-S3 the search stands aside while the link retries", () => {
  it.each(["strap", "turbo"] as const)("1334-S3 %s", async (kind) => {
    const w = world(kind);
    let notified = 0;
    w.d.subscribe(() => notified++);
    w.made[0]?.set(false);
    w.made[0]?.startRetry();
    expect(w.d.link(kind)).toBe("retrying");
    w.tick();
    w.d.search();
    await w.settle();
    expect(w.calls.filter((c) => c === "dev")).toHaveLength(0);
    w.made[0]?.giveUp();
    expect(w.d.link(kind)).toBe("lost");
    expect(notified).toBeGreaterThan(0);
    w.tick();
    await w.settle();
    expect(w.calls.filter((c) => c === "dev")).toHaveLength(1);
  });
});
