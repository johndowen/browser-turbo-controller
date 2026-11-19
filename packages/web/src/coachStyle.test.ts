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
    saveCoach({ on: true, volume: 0.5, style: "aggressive" }, storage);
    expect(readCoach(storage).style).toBe("aggressive");
  });
  it("falls back to Encouraging for a missing or unknown style", () => {
    const storage = memory();
    expect(readCoach(storage).style).toBe("encouraging");
    storage.setItem(
      COACH_STORAGE_KEY,
      JSON.stringify({ on: true, style: "x" }),
    );
    expect(readCoach(storage).style).toBe("encouraging");
  });
  it("maps a remembered old style to a tone and survives one that no longer exists", () => {
    const storage = memory();
    const style = (value: string) => {
      storage.setItem(
        COACH_STORAGE_KEY,
        JSON.stringify({ on: true, style: value }),
      );
      return readCoach(storage).style;
    };
    expect(style("calm")).toBe("encouraging");
    expect(style("driving")).toBe("aggressive");
    expect(style("drill-sergeant")).toBe("aggressive");
  });
});
