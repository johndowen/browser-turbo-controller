import { describe, expect, it } from "vitest";
import {
  type BluetoothLogEntry,
  bluetoothLog,
  LOG_CAPACITY,
  type LogStorage,
  logConnectedDevices,
  loggedBluetooth,
  loggedMemory,
  loggedSearch,
} from "./bluetoothLog.js";
import { connectedDevices } from "./connectedDevices.js";
import { simulatedHeartRateStrap, simulatedTurbo } from "./device.js";
import type {
  BluetoothPort,
  DeviceMemory,
  DeviceSearch,
} from "./deviceSearch.js";

function fakeStorage(): LogStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}
const brokenStorage: LogStorage = {
  getItem() {
    throw new Error("denied");
  },
  setItem() {
    throw new Error("full");
  },
};
function make(storage: LogStorage = fakeStorage()) {
  let t = 1000;
  const now = () => t++;
  return {
    log: bluetoothLog({ now, storage, context: () => ({ origin: "x" }) }),
    now,
    storage,
  };
}

describe("Bluetooth log", () => {
  it("stamps entries and keeps them oldest first", () => {
    const { log } = make();
    log.record("a", "one");
    log.record("b", "two", { n: 1 });
    expect(log.entries()).toEqual([
      { at: 1000, source: "a", event: "one" },
      { at: 1001, source: "b", event: "two", detail: { n: 1 } },
    ]);
  });

  it("keeps only the newest 1000", () => {
    const { log } = make();
    for (let i = 0; i < LOG_CAPACITY + 5; i++) log.record("s", `e${i}`);
    expect(log.entries()).toHaveLength(LOG_CAPACITY);
    expect(log.entries()[0]?.event).toBe("e5");
  });

  it("survives a reload and can be cleared", () => {
    const { log, storage } = make();
    log.record("s", "kept");
    const reloaded = make(storage).log;
    expect(reloaded.entries().map((e) => e.event)).toEqual(["kept"]);
    reloaded.clear();
    expect(make(storage).log.entries()).toEqual([]);
  });

  it("never throws when storage is unavailable", () => {
    const { log } = make(brokenStorage);
    expect(() => log.record("s", "e")).not.toThrow();
    expect(log.entries()).toHaveLength(1);
    expect(() => log.clear()).not.toThrow();
  });

  it("tells subscribers after an add and a clear until they unsubscribe", () => {
    const { log } = make();
    let told = 0;
    const off = log.subscribe(() => told++);
    log.record("s", "e");
    log.clear();
    expect(told).toBe(2);
    off();
    log.record("s", "e");
    expect(told).toBe(2);
  });

  it("echoes each entry", () => {
    const seen: BluetoothLogEntry[] = [];
    const log = bluetoothLog({
      now: () => 5,
      storage: fakeStorage(),
      echo: (e) => seen.push(e),
    });
    log.record("s", "e");
    expect(seen).toHaveLength(1);
  });

  it("exports a header line then one JSON line per entry", () => {
    const { log } = make();
    log.record("a", "one");
    log.record("b", "two");
    const lines = log.exportText().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("2 entries");
    expect(lines[0]).toContain('{"origin":"x"}');
    expect(JSON.parse(lines[1] ?? "").event).toBe("one");
    expect(JSON.parse(lines[2] ?? "").event).toBe("two");
  });
});

function fakePort(extra: Partial<BluetoothPort> = {}): BluetoothPort {
  return {
    permitted: async () => [{ id: "a", name: "A" }],
    pair: async () => ({ ok: false, message: "No device chosen." }),
    connectTurbo: async () => simulatedTurbo(),
    connectSensor: async () => simulatedHeartRateStrap(),
    close: async () => {},
    ...extra,
  };
}

describe("logged Bluetooth port", () => {
  it("logs a success with its outcome and duration and returns the result unchanged", async () => {
    const { log, now } = make();
    const turbo = simulatedTurbo();
    const port = loggedBluetooth(
      fakePort({ connectTurbo: async () => turbo }),
      log,
      now,
    );
    expect(await port.connectTurbo("a")).toBe(turbo);
    expect(await port.permitted()).toEqual([{ id: "a", name: "A" }]);
    const [connect, listed] = log.entries();
    expect(connect).toMatchObject({
      source: "port",
      event: "connectTurbo",
      detail: { id: "a", ok: true },
    });
    expect(listed?.detail).toMatchObject({ devices: [{ id: "a", name: "A" }] });
    expect(connect?.detail).toMatchObject({ ms: expect.any(Number) });
  });

  it("logs a failure with the error's name and message and rethrows the same error", async () => {
    const { log, now } = make();
    const boom = Object.assign(new Error("no service"), {
      name: "NetworkError",
    });
    const port = loggedBluetooth(
      fakePort({
        connectSensor: async () => {
          throw boom;
        },
      }),
      log,
      now,
    );
    await expect(port.connectSensor("strap", "a")).rejects.toBe(boom);
    expect(log.entries()[0]?.detail).toMatchObject({
      ok: false,
      error: { name: "NetworkError", message: "no service" },
    });
  });

  it("offers revoke and advertising only when the port has them, and forwards advertisements", () => {
    const { log, now } = make();
    const bare = loggedBluetooth(fakePort(), log, now);
    expect(bare.revoke).toBeUndefined();
    expect(bare.onAdvertising).toBeUndefined();
    let emit: (id: string) => void = () => {};
    const full = loggedBluetooth(
      fakePort({
        revoke: async () => {},
        onAdvertising: (l) => {
          emit = l;
          return () => {};
        },
      }),
      log,
      now,
    );
    expect(full.revoke).toBeDefined();
    const seen: string[] = [];
    full.onAdvertising?.((id) => seen.push(id));
    emit("z");
    expect(seen).toEqual(["z"]);
    expect(log.entries()[0]).toMatchObject({
      event: "advertisement",
      detail: { id: "z" },
    });
  });
});

describe("logged device memory", () => {
  it("logs remember, forget and clear, passes them through and does not log reads", () => {
    const { log } = make();
    const stored: { id: string; name: string; lastUsed: number }[] = [];
    const inner: DeviceMemory = {
      list: () => stored,
      remember: (_k, d) => void stored.push(d),
      forget: (_k, id) =>
        void stored.splice(
          0,
          stored.length,
          ...stored.filter((d) => d.id !== id),
        ),
      clear: () => void stored.splice(0),
    };
    const memory = loggedMemory(inner, log);
    memory.remember("turbo", { id: "a", name: "A", lastUsed: 1 });
    expect(memory.list("turbo")).toHaveLength(1);
    memory.forget("turbo", "a");
    memory.clear();
    expect(stored).toHaveLength(0);
    expect(log.entries().map((e) => e.event)).toEqual([
      "remember",
      "forget",
      "clear",
    ]);
  });
});

describe("logged connected devices", () => {
  it("logs state changes per kind and an unexpected disconnect", () => {
    const { log } = make();
    const devices = connectedDevices();
    logConnectedDevices(devices, log);
    const strap = simulatedHeartRateStrap();
    devices.pairSensor("strap", strap);
    expect(log.entries()[0]).toMatchObject({
      event: "state",
      detail: { kind: "strap", state: "connected" },
    });
    strap.drop();
    expect(log.entries().map((e) => e.event)).toEqual([
      "state",
      "state",
      "disconnect",
    ]);
    expect(log.entries()[2]?.detail).toEqual({
      kind: "strap",
      intentional: false,
    });
  });
});

describe("logged Bluetooth port closing and revoking", () => {
  it("logs a close and a revoke and forwards them to the port", async () => {
    const { log, now } = make();
    const closed: string[] = [];
    const revoked: string[] = [];
    const port = loggedBluetooth(
      fakePort({
        close: async (id) => void closed.push(id),
        revoke: async (id) => void revoked.push(id),
      }),
      log,
      now,
    );
    await port.close("a");
    await port.revoke?.("b");
    expect(closed).toEqual(["a"]);
    expect(revoked).toEqual(["b"]);
    expect(log.entries().map((e) => [e.event, e.detail])).toEqual([
      ["close", expect.objectContaining({ id: "a", ok: true })],
      ["revoke", expect.objectContaining({ id: "b", ok: true })],
    ]);
  });
});

describe("logged search", () => {
  it("logs start, stop, each trigger and a disconnect the Rider asked for, and forwards them", () => {
    const { log } = make();
    const calls: string[] = [];
    // Only the four logged calls matter here; the other methods pass through untouched.
    const search = {
      start: () => void calls.push("start"),
      stop: () => void calls.push("stop"),
      search: () => void calls.push("search"),
      disconnect: (kind: string) => void calls.push(`disconnect ${kind}`),
    } as unknown as DeviceSearch;
    const logged = loggedSearch(search, log);
    logged.start();
    logged.search();
    logged.disconnect("turbo");
    logged.stop();
    expect(calls).toEqual(["start", "search", "disconnect turbo", "stop"]);
    expect(log.entries().map((e) => [e.source, e.event, e.detail])).toEqual([
      ["search", "start", undefined],
      ["search", "trigger", undefined],
      ["devices", "disconnect", { kind: "turbo", intentional: true }],
      ["search", "stop", undefined],
    ]);
  });
});
