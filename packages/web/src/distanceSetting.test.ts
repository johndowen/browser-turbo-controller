import { describe, expect, it } from "vitest";
import {
  nextDistanceView,
  readDistanceView,
  saveDistanceView,
} from "./distanceSetting.js";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

describe("distance view setting", () => {
  it("a new Rider sees Speed and a returning Rider's choice is remembered", () => {
    const store = memory();
    expect(readDistanceView(store)).toBe("speed");
    saveDistanceView("distance", store);
    expect(readDistanceView(store)).toBe("distance");
    store.setItem("turbo-distance-view", "junk");
    expect(readDistanceView(store)).toBe("speed");
  });

  it("switches between Speed and Distance", () => {
    expect(nextDistanceView("speed")).toBe("distance");
    expect(nextDistanceView("distance")).toBe("speed");
  });
});
