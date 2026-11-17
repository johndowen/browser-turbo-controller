import { describe, expect, it } from "vitest";
import { COACH_STORAGE_KEY, readCoach, saveCoach } from "./coachSettings.js";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("Coach style choice", () => {
  it("survives a reload", () => {
    const storage = memory();
    saveCoach({ on: true, volume: 0.5, style: "driving" }, storage);
    expect(readCoach(storage).style).toBe("driving");
  });
  it("falls back to calm for a missing or unknown style", () => {
    const storage = memory();
    expect(readCoach(storage).style).toBe("calm");
    storage.setItem(
      COACH_STORAGE_KEY,
      JSON.stringify({ on: true, style: "x" }),
    );
    expect(readCoach(storage).style).toBe("calm");
  });
});
