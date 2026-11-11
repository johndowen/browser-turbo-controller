import { describe, expect, it } from "vitest";
import {
  type BluetoothLogEntry,
  bluetoothLog,
  LOG_CAPACITY,
  type LogStorage,
} from "./bluetoothLog.js";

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
