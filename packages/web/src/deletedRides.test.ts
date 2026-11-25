import { beforeEach, describe, expect, it } from "vitest";
import { deletedRides } from "./deletedRides.js";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});

describe("deletedRides", () => {
  it("new Rider has no deleted Rides and a first delete is remembered", () => {
    expect(deletedRides.has("r1")).toBe(false);
    deletedRides.add("r1");
    expect(deletedRides.has("r1")).toBe(true);
  });

  it("returning Rider's deleted Rides are still remembered after a reload and ignore corrupt storage", () => {
    deletedRides.add("r1");
    deletedRides.add("r2");
    expect(deletedRides.has("r1")).toBe(true);
    expect(deletedRides.has("r2")).toBe(true);
    store.set("turbo.deletedRides", "not json");
    expect(deletedRides.has("r1")).toBe(false);
  });
});
