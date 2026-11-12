import { describe, expect, it } from "vitest";
import { bluetoothLog, type LogStorage } from "./bluetoothLog.js";
import type { DeviceKind } from "./connectedDevices.js";
import {
  type Device,
  simulatedHeartRateStrap,
  simulatedPowerMeter,
  simulatedTurbo,
  type Turbo,
} from "./device.js";
import {
  type BluetoothPort,
  connectWithRetry,
  type DeviceMemory,
  type KnownDevice,
  NUDGE_AFTER_MS,
  type PairOutcome,
} from "./deviceSearch.js";
import { devices } from "./devices.js";

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function setup(opts: {
  known?: KnownDevice[];
  knownStraps?: KnownDevice[];
  knownMeters?: KnownDevice[];
  storageBroken?: boolean;
  supported?: boolean;
  /** Whether the port reports adapter availability, and its first answer. */
  adapter?: boolean;
  revokes?: boolean;
  log?: ReturnType<typeof bluetoothLog>;
}) {
  const stored: Record<DeviceKind, KnownDevice[]> = {
    turbo: [...(opts.known ?? [])],
    strap: [...(opts.knownStraps ?? [])],
    meter: [...(opts.knownMeters ?? [])],
  };
  const memory: DeviceMemory = {
    list(kind) {
      if (opts.storageBroken) throw new Error("denied");
      return stored[kind];
    },
    remember(kind, device) {
      if (opts.storageBroken) throw new Error("denied");
      const list = stored[kind];
      const i = list.findIndex((d) => d.id === device.id);
      if (i >= 0) list[i] = device;
      else list.push(device);
    },
    forget(kind, id) {
      if (opts.storageBroken) throw new Error("denied");
      stored[kind] = stored[kind].filter((d) => d.id !== id);
    },
    clear() {
      for (const kind of KINDS) stored[kind].length = 0;
    },
  };
  const closed: string[] = [];
  const revoked: string[] = [];
  const reachable = new Map<string, Device>();
  const permitted = new Set<string>();
  let gate: Promise<void> | null = null;
  let advertise: (id: string) => void = () => {};
  let running = 0;
  let mostAtOnce = 0;
  const order: string[] = [];
  const connect = async (id: string) => {
    running++;
    mostAtOnce = Math.max(mostAtOnce, running);
    try {
      if (gate) await gate;
      await Promise.resolve();
      const failure = failures.get(id);
      if (failure) throw failure;
      const device = reachable.get(id);
      if (!device) throw new Error("out of range");
      order.push(id);
      return device;
    } finally {
      running--;
    }
  };
  let adapterUp = opts.adapter ?? true;
  let adapterListener: (available: boolean) => void = () => {};
  const failures = new Map<string, Error>();
  const choices = new Map<DeviceKind, PairOutcome>();
  let pairGate: Promise<void> | null = null;
  const bluetooth: BluetoothPort = {
    async pair(kind) {
      if (pairGate) await pairGate;
      return choices.get(kind) ?? { ok: false, message: "No device chosen." };
    },
    async permitted() {
      if (opts.supported === false) throw new Error("unsupported");
      return [...permitted].map((id) => ({ id, name: id }));
    },
    async connectTurbo(id) {
      return (await connect(id)) as Turbo;
    },
    connectSensor: (_kind, id) => connect(id),
    async close(id) {
      closed.push(id);
    },
    ...(opts.revokes === false
      ? {}
      : {
          async revoke(id: string) {
            revoked.push(id);
          },
        }),
    onAdvertising(listener) {
      advertise = listener;
      return () => {};
    },
    ...(opts.adapter === undefined
      ? {}
      : {
          adapter: {
            available: async () => adapterUp,
            onChange(listener: (available: boolean) => void) {
              adapterListener = listener;
              return () => {};
            },
          },
        }),
  };
  const clock = { now: 1000 };
  let tick: () => void = () => {};
  const timer = {
    now: () => clock.now,
    every(_ms: number, fn: () => void) {
      tick = fn;
      return () => {};
    },
  };
  const all = devices({ memory, bluetooth, timer, log: opts.log });
  return {
    devices: all,
    search: all,
    stored: stored.turbo,
    storedOf: (kind: DeviceKind) => stored[kind],
    closed,
    revoked,
    storedStraps: stored.strap,
    mostAtOnce: () => mostAtOnce,
    order,
    appears(id: string, device: Device = simulatedTurbo()) {
      permitted.add(id);
      reachable.set(id, device);
    },
    permitOnly(id: string) {
      permitted.add(id);
    },
    hold() {
      let release: () => void = () => {};
      gate = new Promise<void>((r) => {
        release = r;
      });
      return () => {
        gate = null;
        release();
      };
    },
    /** What the Rider picks in the chooser for a kind. */
    choose(kind: DeviceKind, id: string, device: Device) {
      choices.set(kind, { ok: true, id, device });
    },
    chooseFailure(kind: DeviceKind, message: string) {
      choices.set(kind, { ok: false, message });
    },
    holdPair() {
      let release: () => void = () => {};
      pairGate = new Promise<void>((r) => {
        release = r;
      });
      return () => {
        pairGate = null;
        release();
      };
    },
    setAdapter(available: boolean) {
      adapterUp = available;
      adapterListener(available);
    },
    failConnect(id: string, message: string) {
      failures.set(id, new Error(message));
    },
    clearFailure(id: string) {
      failures.delete(id);
    },
    tick: () => tick(),
    clock,
    advertise: (id: string) => advertise(id),
  };
}

const KINDS: readonly DeviceKind[] = ["turbo", "strap", "meter"];
const whoop = { id: "whoop", name: "WHOOP", lastUsed: 5 };
const stages = { id: "stages", name: "Stages", lastUsed: 7 };
const kickr = { id: "kickr", name: "KICKR", lastUsed: 10 };

describe("wake-up hints and the still-not-found nudge", () => {
  const known = (id: string): KnownDevice => ({ id, name: id, lastUsed: 1 });

  it("shows a hint per kind at once and the nudge only after the quiet period", async () => {
    const t = setup({
      known: [known("t")],
      knownStraps: [known("s")],
      knownMeters: [known("m")],
    });
    for (const id of ["t", "s", "m"]) t.permitOnly(id);
    t.search.start();
    await settle();
    expect(t.search.help("turbo")).toEqual({
      hint: "Spin the pedals to wake the Turbo.",
      nudge: null,
    });
    expect(t.search.help("strap")?.hint).toBe(
      "Put the heart-rate strap on to wake it.",
    );
    expect(t.search.help("meter")?.hint).toBe(
      "Spin the cranks to wake the power meter.",
    );
    t.clock.now += NUDGE_AFTER_MS - 1;
    expect(t.search.help("turbo")?.nudge).toBeNull();
    t.clock.now += 1;
    expect(t.search.help("turbo")?.nudge).toMatch(
      /on, in range and not connected/,
    );
  });

  it("gives no help once connected, when not set up, or when disconnected", async () => {
    const t = setup({ known: [known("t")] });
    t.appears("t");
    t.search.start();
    await settle();
    expect(t.search.help("turbo")).toBeNull();
    expect(t.search.help("strap")).toBeNull();
    t.search.disconnect("turbo");
    expect(t.search.help("turbo")).toBeNull();
  });

  it("restarts the quiet period when the device is seen advertising", async () => {
    const t = setup({ known: [known("t")] });
    t.permitOnly("t");
    t.search.start();
    await settle();
    t.clock.now += NUDGE_AFTER_MS;
    t.advertise("t");
    expect(t.search.help("turbo")?.nudge).toBeNull();
  });
});

describe("device search", () => {
  it("connects nothing when nothing is remembered", async () => {
    const t = setup({});
    t.appears("kickr");
    t.search.start();
    await settle();
    expect(t.devices.connectedKinds()).toEqual([]);
  });

  it("connects a remembered Turbo at start", async () => {
    const t = setup({ known: [kickr] });
    t.appears("kickr");
    t.search.start();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("connects a Turbo that appears later, on the timer", async () => {
    const t = setup({ known: [kickr] });
    t.search.start();
    await settle();
    expect(t.devices.state("turbo")).toBe("none");
    t.appears("kickr");
    t.tick();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("searches again when the Rider returns to the page", async () => {
    const t = setup({ known: [kickr] });
    t.search.start();
    await settle();
    t.appears("kickr");
    t.search.search();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("searches when a known device is seen advertising", async () => {
    const t = setup({ known: [kickr] });
    t.search.start();
    await settle();
    t.appears("kickr");
    t.advertise("kickr");
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("skips an unreachable device and connects the next one", async () => {
    const t = setup({
      known: [kickr, { id: "other", name: "Other", lastUsed: 5 }],
    });
    t.permitOnly("kickr");
    t.appears("other");
    t.search.start();
    await settle();
    expect(t.devices.turbo).not.toBeNull();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("keeps searching after an unreachable device", async () => {
    const t = setup({ known: [kickr] });
    t.permitOnly("kickr");
    t.search.start();
    await settle();
    expect(t.devices.state("turbo")).toBe("none");
    t.appears("kickr");
    t.tick();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("yields nothing, without errors, when storage is unavailable", async () => {
    const t = setup({ known: [kickr], storageBroken: true });
    t.appears("kickr");
    t.search.start();
    await settle();
    expect(t.devices.connectedKinds()).toEqual([]);
  });

  it("yields nothing, without errors, when the browser cannot list devices", async () => {
    const t = setup({ known: [kickr], supported: false });
    t.search.start();
    await settle();
    expect(t.devices.connectedKinds()).toEqual([]);
  });

  it("pairs a Turbo by hand, hands it to its owner and remembers it, tolerating broken storage", async () => {
    const t = setup({});
    const turbo = simulatedTurbo();
    t.choose("turbo", "kickr", turbo);
    expect(await t.search.pair("turbo")).toMatchObject({
      ok: true,
      id: "kickr",
    });
    expect(t.devices.turbo).toBe(turbo);
    expect(t.stored).toEqual([
      { id: "kickr", name: turbo.name, lastUsed: 1000 },
    ]);
    const broken = setup({ storageBroken: true });
    broken.choose("turbo", "x", simulatedTurbo());
    expect((await broken.search.pair("turbo")).ok).toBe(true);
    expect(broken.devices.state("turbo")).toBe("connected");
  });

  it("a hand-paired Turbo is remembered like a found one and reconnects next time", async () => {
    const first = setup({});
    first.choose("turbo", "kickr", simulatedTurbo());
    await first.search.pair("turbo");
    const next = setup({ known: first.stored });
    next.appears("kickr");
    next.search.start();
    await settle();
    expect(next.devices.state("turbo")).toBe("connected");
  });

  it("a failed hand pairing gives the message, pairs nothing and remembers nothing", async () => {
    const t = setup({});
    t.chooseFailure("turbo", "Could not reach the Turbo.");
    expect(await t.search.pair("turbo")).toEqual({
      ok: false,
      message: "Could not reach the Turbo.",
    });
    expect(t.devices.connectedKinds()).toEqual([]);
    expect(t.stored).toEqual([]);
  });

  it("pairs a Turbo found by search without the chooser", async () => {
    const t = setup({ known: [kickr] });
    t.appears("kickr");
    t.search.start();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
    expect(t.stored[0]?.lastUsed).toBe(1000);
  });
});

describe("manual pair wins over automatic connection", () => {
  it("drops a late automatic result when a manual pair started mid-search, and leaves it open", async () => {
    const t = setup({ known: [kickr] });
    t.appears("kickr");
    const release = t.hold();
    t.search.start();
    await settle();
    const chosen = simulatedTurbo();
    t.choose("turbo", "other", chosen);
    const releasePair = t.holdPair();
    const manual = t.search.pair("turbo");
    release();
    await settle();
    expect(t.devices.state("turbo")).toBe("none");
    expect(t.devices.connectedKinds()).toEqual([]);
    expect(t.closed).toEqual([]);
    releasePair();
    await manual;
    expect(t.devices.turbo).toBe(chosen);
  });

  it("pauses automatic attempts during the manual pair and resumes after", async () => {
    const t = setup({ known: [kickr] });
    t.appears("kickr");
    t.choose("turbo", "mine", simulatedTurbo());
    const releasePair = t.holdPair();
    const manual = t.search.pair("turbo");
    t.search.start();
    t.tick();
    await settle();
    expect(t.devices.state("turbo")).toBe("none");
    releasePair();
    await manual;
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
    expect(t.order).toEqual([]);
  });
});

describe("retrying a dropped connect", () => {
  const dropped = () => new Error("GATT Server is disconnected.");
  const noWait = async () => {};

  it("retries a drop up to three times, then succeeds", async () => {
    let calls = 0;
    const result = await connectWithRetry(async () => {
      if (++calls <= 3) throw dropped();
      return "ok";
    }, noWait);
    expect(result).toBe("ok");
  });

  it("fails after three retries of a drop", async () => {
    let calls = 0;
    await expect(
      connectWithRetry(async () => {
        calls++;
        throw dropped();
      }, noWait),
    ).rejects.toThrow("GATT Server is disconnected");
    expect(calls).toBe(4);
  });

  it("waits half a second between retries", async () => {
    const waits: number[] = [];
    let calls = 0;
    await connectWithRetry(
      async () => {
        if (++calls < 3) throw dropped();
      },
      async (ms) => void waits.push(ms),
    );
    expect(waits).toEqual([500, 500]);
  });

  it("does not retry an unrelated error", async () => {
    let calls = 0;
    await expect(
      connectWithRetry(async () => {
        calls++;
        throw new Error("Turbo refused");
      }, noWait),
    ).rejects.toThrow("Turbo refused");
    expect(calls).toBe(1);
  });
});

describe("strap and power meter", () => {
  const all = () =>
    setup({ known: [kickr], knownStraps: [whoop], knownMeters: [stages] });

  it("connects all three kinds, one attempt at a time", async () => {
    const t = all();
    t.appears("kickr");
    t.appears("whoop", simulatedHeartRateStrap(90));
    t.appears("stages", simulatedPowerMeter(200));
    t.search.start();
    await settle();
    expect(t.devices.connectedKinds()).toEqual(["turbo", "strap", "meter"]);
    expect(t.mostAtOnce()).toBe(1);
  });

  it("a strap that is switched off never blocks the Turbo or the meter", async () => {
    const t = all();
    t.appears("kickr");
    t.appears("stages", simulatedPowerMeter(200));
    t.search.start();
    await settle();
    expect(t.devices.connectedKinds()).toEqual(["turbo", "meter"]);
  });

  it("a strap that fails to connect never blocks the others", async () => {
    const t = all();
    t.permitOnly("whoop");
    t.appears("kickr");
    t.appears("stages", simulatedPowerMeter(200));
    t.search.start();
    await settle();
    expect(t.devices.state("strap")).toBe("none");
    expect(t.devices.state("meter")).toBe("connected");
  });

  it("connects the strap that appears later, on the timer", async () => {
    const t = all();
    t.appears("kickr");
    t.search.start();
    await settle();
    t.appears("whoop", simulatedHeartRateStrap(90));
    t.tick();
    await settle();
    expect(t.devices.connectedKinds()).toEqual(["turbo", "strap"]);
  });

  it("works with only a Turbo remembered", async () => {
    const t = setup({ known: [kickr] });
    t.appears("kickr");
    t.search.start();
    await settle();
    expect(t.devices.connectedKinds()).toEqual(["turbo"]);
  });

  it("keeps one device per kind, preferring the most recent", async () => {
    const t = setup({
      knownStraps: [whoop, { id: "polar", name: "Polar", lastUsed: 9 }],
    });
    t.appears("whoop", simulatedHeartRateStrap(90));
    t.appears("polar", simulatedHeartRateStrap(80));
    t.search.start();
    await settle();
    expect(t.order).toEqual(["polar"]);
    expect(t.devices.strap?.name).toBe(simulatedHeartRateStrap(80).name);
  });

  it("remembers a strap paired by hand and a meter connected automatically", async () => {
    const t = all();
    t.choose("strap", "new", simulatedHeartRateStrap(70));
    await t.search.pair("strap");
    expect(t.storedStraps.map((d) => d.id)).toContain("new");
    t.appears("stages", simulatedPowerMeter(200));
    t.search.start();
    await settle();
    expect(t.storedOf("meter").find((d) => d.id === "stages")?.lastUsed).toBe(
      1000,
    );
  });

  it("a manual pair also pauses strap attempts and drops a late strap", async () => {
    const t = setup({ knownStraps: [whoop] });
    t.appears("whoop", simulatedHeartRateStrap(90));
    const release = t.hold();
    t.search.start();
    await settle();
    t.choose("strap", "mine", simulatedHeartRateStrap(70));
    const releasePair = t.holdPair();
    const manual = t.search.pair("strap");
    release();
    await settle();
    expect(t.devices.state("strap")).toBe("none");
    releasePair();
    await manual;
  });

  it("falls back to another known device when the most recent is absent", async () => {
    const t = setup({
      knownStraps: [whoop, { id: "polar", name: "Polar", lastUsed: 9 }],
    });
    t.appears("whoop", simulatedHeartRateStrap(90));
    t.search.start();
    await settle();
    expect(t.order).toEqual(["whoop"]);
  });

  it("pairing a known device again updates it instead of duplicating it", async () => {
    const t = setup({ knownStraps: [whoop] });
    t.choose("strap", "whoop", simulatedHeartRateStrap(70));
    await t.search.pair("strap");
    expect(t.storedStraps).toEqual([
      { id: "whoop", name: simulatedHeartRateStrap(70).name, lastUsed: 1000 },
    ]);
  });

  it("skips a device the browser no longer permits and reports it needs a fresh pair", async () => {
    const t = setup({
      knownStraps: [whoop, { id: "polar", name: "Polar", lastUsed: 9 }],
    });
    t.appears("whoop", simulatedHeartRateStrap(90));
    t.search.start();
    await settle();
    expect(t.devices.strap).toBeDefined();
    expect(t.search.needsFreshPair("strap").map((d) => d.id)).toEqual([
      "polar",
    ]);
    expect(t.search.needsFreshPair("turbo")).toEqual([]);
  });

  it("never reports a connected device as needing a fresh pair, even when the browser lists nothing", async () => {
    const t = setup({
      known: [kickr],
      knownStraps: [whoop],
      knownMeters: [{ id: "stages", name: "Stages", lastUsed: 1 }],
    });
    t.choose("turbo", "kickr", simulatedTurbo());
    t.choose("strap", "whoop", simulatedHeartRateStrap(70));
    t.choose("meter", "stages", simulatedPowerMeter(200));
    await t.search.pair("turbo");
    await t.search.pair("strap");
    await t.search.pair("meter");
    t.search.start();
    await settle();
    for (const kind of ["turbo", "strap", "meter"] as const)
      expect(t.search.needsFreshPair(kind)).toEqual([]);
    t.search.disconnect("turbo");
    expect(t.search.needsFreshPair("turbo").map((d) => d.id)).toEqual([
      "kickr",
    ]);
  });

  it("reports nothing as needing a fresh pair when the browser cannot list devices", async () => {
    const t = setup({ knownStraps: [whoop], supported: false });
    t.search.start();
    await settle();
    expect(t.search.needsFreshPair("strap")).toEqual([]);
  });

  describe("forget and disconnect", () => {
    const connected = async (opts: Parameters<typeof setup>[0] = {}) => {
      const t = setup({
        known: [kickr, { id: "wahoo", name: "Wahoo", lastUsed: 1 }],
        knownStraps: [whoop],
        ...opts,
      });
      t.appears("kickr");
      t.appears("whoop", simulatedHeartRateStrap());
      t.search.start();
      await settle();
      return t;
    };

    it("forgets everything: disconnects, clears memory and pauses, nothing reconnects", async () => {
      const t = await connected();
      t.search.disconnect("strap");
      t.search.forgetAll();
      await settle();
      expect(t.devices.state("turbo")).toBe("none");
      expect(t.devices.state("strap")).toBe("none");
      expect(t.storedOf("turbo")).toEqual([]);
      expect(t.storedOf("strap")).toEqual([]);
      expect(t.search.paused("strap")).toEqual([]);
      expect(t.closed).toContain("kickr");
      t.search.search();
      await settle();
      expect(t.devices.state("turbo")).toBe("none");
      expect(t.search.help("turbo")).toBeNull();
    });

    it("forgets everything with nothing connected, without error", () => {
      const t = setup({});
      expect(() => t.search.forgetAll()).not.toThrow();
    });

    it("pairs again after forgetting everything as on a first run", async () => {
      const t = await connected();
      t.search.forgetAll();
      await settle();
      expect(t.search.paused("turbo")).toEqual([]);
      expect(t.search.needsFreshPair("turbo")).toEqual([]);
    });

    it("forgets only that device, closes it and revokes permission", async () => {
      const t = await connected();
      t.search.forget("turbo", "kickr");
      await settle();
      expect(t.storedOf("turbo").map((d) => d.id)).toEqual(["wahoo"]);
      expect(t.storedOf("strap").map((d) => d.id)).toEqual(["whoop"]);
      expect(t.devices.state("turbo")).toBe("none");
      expect(t.devices.state("strap")).toBe("connected");
      expect(t.closed).toEqual(["kickr"]);
      expect(t.revoked).toEqual(["kickr"]);
    });

    it("forgets a device that is not connected without closing anything", async () => {
      const t = await connected();
      t.search.forget("turbo", "wahoo");
      await settle();
      expect(t.storedOf("turbo").map((d) => d.id)).toEqual(["kickr"]);
      expect(t.devices.state("turbo")).toBe("connected");
      expect(t.closed).toEqual([]);
      expect(t.revoked).toEqual(["wahoo"]);
    });

    it("forgets when the browser cannot revoke permission", async () => {
      const t = await connected({ revokes: false });
      t.search.forget("turbo", "kickr");
      await settle();
      expect(t.storedOf("turbo").map((d) => d.id)).toEqual(["wahoo"]);
      expect(t.closed).toEqual(["kickr"]);
    });

    it("forgets even when storage is unavailable", async () => {
      const t = setup({ storageBroken: true });
      t.search.forget("turbo", "kickr");
      await settle();
      expect(t.revoked).toEqual(["kickr"]);
    });

    it("disconnects, keeps the device known and stops reconnecting it", async () => {
      const t = await connected();
      t.search.disconnect("turbo");
      await settle();
      expect(t.closed).toEqual(["kickr"]);
      expect(t.revoked).toEqual([]);
      expect(t.storedOf("turbo").map((d) => d.id)).toContain("kickr");
      expect(t.devices.state("turbo")).toBe("none");
      t.search.search();
      t.tick();
      t.advertise("kickr");
      await settle();
      expect(t.devices.state("turbo")).toBe("none");
      expect(t.search.paused("turbo").map((d) => d.id)).toEqual(["kickr"]);
    });

    it("lets another known device of the kind connect while one is paused", async () => {
      const t = await connected();
      t.appears("wahoo");
      t.search.disconnect("turbo");
      await settle();
      t.search.search();
      await settle();
      expect(t.devices.turbo).not.toBeNull();
      expect(t.order.at(-1)).toBe("wahoo");
    });

    it("reconnects when the Rider asks", async () => {
      const t = await connected();
      t.search.disconnect("turbo");
      await settle();
      t.search.reconnect("turbo");
      await settle();
      expect(t.devices.state("turbo")).toBe("connected");
      expect(t.search.paused("turbo")).toEqual([]);
    });

    it("forgetting a paused device clears its pause", async () => {
      const t = await connected();
      t.search.disconnect("turbo");
      t.search.forget("turbo", "kickr");
      await settle();
      expect(t.search.paused("turbo")).toEqual([]);
    });
  });
});

describe("the log Devices records itself", () => {
  const newLog = () => {
    const data = new Map<string, string>();
    const storage: LogStorage = {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
    };
    return bluetoothLog({ now: () => 1, storage });
  };
  const names = (log: ReturnType<typeof newLog>) =>
    log.entries().map((e) => `${e.source}:${e.event}`);

  it("records a hand pairing as open, then port and memory steps, then connected", async () => {
    const log = newLog();
    const t = setup({ log });
    t.choose("turbo", "kickr", simulatedTurbo());
    await t.search.pair("turbo");
    const logged = names(log);
    expect(logged.indexOf("pairing:open")).toBe(0);
    expect(logged).toContain("memory:remember");
    expect(logged.at(-1)).toBe("pairing:connected");
    expect(log.entries().at(-1)?.detail).toEqual({
      kind: "turbo",
      id: "kickr",
    });
  });

  it("records a failed pairing with the Rider's message", async () => {
    const log = newLog();
    const t = setup({ log });
    t.chooseFailure("strap", "Nothing chosen.");
    await t.search.pair("strap");
    expect(log.entries().map((e) => e.event)).toEqual(["open", "failed"]);
    expect(log.entries()[1]?.detail).toEqual({
      kind: "strap",
      message: "Nothing chosen.",
    });
  });

  it("records every port call of an automatic search, with the search's own steps", async () => {
    const log = newLog();
    const t = setup({ known: [kickr], log });
    t.appears("kickr");
    t.search.start();
    await settle();
    t.search.disconnect("turbo");
    await settle();
    t.search.stop();
    const logged = names(log);
    for (const expected of [
      "search:start",
      "port:permitted",
      "port:connectTurbo",
      "memory:remember",
      "devices:state",
      "devices:disconnect",
      "port:close",
      "search:stop",
    ])
      expect(logged).toContain(expected);
  });

  it("records failed calls, advertisements, forgetting and a drop the Rider did not ask for", async () => {
    const log = newLog();
    const t = setup({ known: [kickr, whoop], log });
    t.permitOnly("whoop");
    t.search.start();
    await settle();
    t.advertise("whoop");
    t.appears("kickr");
    t.search.search();
    await settle();
    t.search.forget("turbo", "kickr");
    await settle();
    const failed = log.entries().find((e) => e.event === "connectTurbo");
    expect(failed?.detail).toMatchObject({ ok: false });
    const logged = names(log);
    for (const expected of [
      "port:advertisement",
      "memory:forget",
      "port:revoke",
    ])
      expect(logged).toContain(expected);
  });

  it("logs a connected device that drops as an unexpected disconnect", async () => {
    const log = newLog();
    const t = setup({ known: [kickr], log });
    const turbo = simulatedTurbo();
    let tell: (connected: boolean) => void = () => {};
    let up = true;
    const flaky: Turbo = {
      ...turbo,
      get connected() {
        return up;
      },
      onConnectionChange(listener) {
        tell = listener;
        return () => {};
      },
    } as Turbo;
    t.appears("kickr", flaky);
    t.search.start();
    await settle();
    up = false;
    tell(false);
    expect(log.entries().find((e) => e.event === "disconnect")?.detail).toEqual(
      { kind: "turbo", intentional: false },
    );
  });

  it("records nothing, and works, without a log", async () => {
    const t = setup({ known: [kickr] });
    t.appears("kickr");
    t.search.start();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });
});

describe("Bluetooth adapter not responding", () => {
  const known = (id: string): KnownDevice => ({ id, name: id, lastUsed: 1 });

  it("shows the adapter state and pauses the search while the adapter is unavailable", async () => {
    const t = setup({ known: [known("t")], adapter: false });
    t.appears("t");
    t.search.start();
    await settle();
    expect(t.search.adapterUnavailable()).toBe(true);
    expect(t.devices.turbo).toBeNull();
    expect(t.search.help("turbo")).toBeNull();
    t.search.search();
    t.tick();
    await settle();
    expect(t.devices.turbo).toBeNull();
  });

  it("resumes by itself and connects the remembered devices when the adapter returns", async () => {
    const t = setup({ known: [known("t")], adapter: false });
    t.appears("t");
    t.search.start();
    await settle();
    let notified = 0;
    t.devices.subscribe(() => notified++);
    t.setAdapter(true);
    await settle();
    expect(t.search.adapterUnavailable()).toBe(false);
    expect(t.devices.state("turbo")).toBe("connected");
    expect(notified).toBeGreaterThan(0);
  });

  it("treats an adapter-level connection failure the same way, and recovers when it returns", async () => {
    const t = setup({ known: [known("t")], adapter: true });
    t.appears("t");
    t.failConnect("t", "Bluetooth adapter is not available.");
    t.search.start();
    await settle();
    expect(t.search.adapterUnavailable()).toBe(true);
    t.clearFailure("t");
    t.setAdapter(false);
    t.setAdapter(true);
    await settle();
    expect(t.search.adapterUnavailable()).toBe(false);
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("does not treat an ordinary device failure as an adapter failure", async () => {
    const t = setup({ known: [known("t")], adapter: true });
    t.appears("t");
    t.failConnect("t", "Device is busy");
    t.search.start();
    await settle();
    expect(t.search.adapterUnavailable()).toBe(false);
  });

  it("treats a failed manual pair that names the adapter the same way", async () => {
    const t = setup({ adapter: true });
    t.chooseFailure("turbo", "Bluetooth adapter is not available.");
    await t.search.pair("turbo");
    expect(t.search.adapterUnavailable()).toBe(true);
  });
});
