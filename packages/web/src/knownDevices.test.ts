import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localStorageMemory } from "./knownDevices.js";

describe("known device memory in local storage", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads the one-device-per-kind shape written by earlier versions", () => {
    store.set(
      "known-devices",
      JSON.stringify({ turbo: { id: "k", name: "KICKR", lastUsed: 3 } }),
    );
    const memory = localStorageMemory();
    expect(memory.list("turbo")).toEqual([
      { id: "k", name: "KICKR", lastUsed: 3 },
    ]);
    memory.remember("turbo", { id: "j", name: "Other", lastUsed: 9 });
    expect(memory.list("turbo").map((d) => d.id)).toEqual(["k", "j"]);
  });

  it("keeps several devices and updates a known one without duplicating", () => {
    const memory = localStorageMemory();
    memory.remember("strap", { id: "a", name: "A", lastUsed: 1 });
    memory.remember("strap", { id: "b", name: "B", lastUsed: 2 });
    memory.remember("strap", { id: "a", name: "A2", lastUsed: 5 });
    expect(memory.list("strap")).toEqual([
      { id: "b", name: "B", lastUsed: 2 },
      { id: "a", name: "A2", lastUsed: 5 },
    ]);
  });

  it("ignores malformed entries", () => {
    store.set("known-devices", JSON.stringify({ strap: [1, null, "x"] }));
    expect(localStorageMemory().list("strap")).toEqual([]);
  });
});
