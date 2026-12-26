import { deleteConfirmation } from "@turbo/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as coachLog from "./coachLog.js";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

describe("2065-S4 the kept Coach log is cleared and nothing else is exported", () => {
  it("2065-S4 clearing area B leaves other keys", () => {
    for (const k of [
      "turbo-coach-log",
      "turbo-coach-log@B",
      "turbo-coach-log@C",
    ])
      store.set(k, "[]");
    store.set("turbo-coach", '{"on":true,"volume":0.4}');
    expect(Object.keys(coachLog)).toEqual(["clearKeptCoachLog"]);
    coachLog.clearKeptCoachLog(localStorage, "B");
    expect([...store.keys()].sort()).toEqual([
      "turbo-coach",
      "turbo-coach-log@C",
    ]);
  });
});

describe("2065-S5 the delete question no longer names the coach log", () => {
  it("2065-S5 both answers", () => {
    expect(deleteConfirmation("Sweet", "Mon", true)).toBe(
      'Delete the Ride "Sweet" from Mon? It is removed from this device and your account on the server. It cannot be recovered. A copy on intervals.icu stays there.',
    );
    expect(deleteConfirmation("Sweet", "Mon", false)).toBe(
      'Delete the Ride "Sweet" from Mon? It is removed from this device, and from your account on the server the next time you sign in. It cannot be recovered. A copy on intervals.icu stays there.',
    );
  });
});
