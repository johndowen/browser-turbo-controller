// Behaviour tests for Main Zone and Duration band, through the core seam.
import { describe, expect, it } from "vitest";
import {
  DURATION_BANDS,
  durationBand,
  mainZone,
  STARTER_WORKOUTS,
  ZONES,
} from "./index.js";

describe("Main Zone", () => {
  it("is the highest Zone with at least 10% of the time", () => {
    // 50m Z2, 5m Z4 (9.1%) -> Z2; 6m Z4 of 56m (10.7%) -> Z4
    expect(mainZone("-50m 65%\n-5m 100%")?.id).toBe("Z2");
    expect(mainZone("-50m 65%\n-6m 100%")?.id).toBe("Z4");
  });

  it("counts exactly 10% as enough", () => {
    expect(mainZone("-9m 65%\n-1m 100%")?.id).toBe("Z4");
  });

  it("splits a Ramp across the Zones it passes through", () => {
    // 10m ramp 30-100%: 5 of 10 minutes are above 65%, Z4 reached at the end
    expect(mainZone("-10m ramp 30-100%")?.id).toBe("Z4");
  });

  it("is defined when no Zone above the lowest reaches 10%", () => {
    expect(mainZone("-60m 40%")).toBe(ZONES[0]);
    expect(mainZone("-58m 40%\n-2m 100%")).toBe(ZONES[0]);
  });

  it("resolves absolute watts against FTP, and is null when that is unknown", () => {
    expect(mainZone("-10m 200w", 200)?.id).toBe("Z4");
    expect(mainZone("-10m 200w", null)).toBeNull();
    expect(mainZone("-10m 65%", null)?.id).toBe("Z2");
  });

  it("is null for text that is not a Workout", () => {
    expect(mainZone("nonsense")).toBeNull();
  });

  it("every Starter Workout has one, with no stored value", () => {
    for (const w of STARTER_WORKOUTS) {
      expect(mainZone(w.text), w.id).not.toBeNull();
      expect("goal" in w).toBe(false);
      expect("mainZone" in w).toBe(false);
    }
  });
});

describe("Duration band", () => {
  const minutes = (m: number) => m * 60;
  it("has five bands", () => {
    expect(DURATION_BANDS.map((b) => b.label)).toEqual([
      "Under 30",
      "30 to 45",
      "45 to 60",
      "60 to 90",
      "Over 90",
    ]);
  });

  it("puts each exact boundary in the longer band, except 90", () => {
    const id = (m: number) => durationBand(minutes(m)).id;
    expect(id(29.9)).toBe("under-30");
    expect(id(30)).toBe("30-45");
    expect(id(44.9)).toBe("30-45");
    expect(id(45)).toBe("45-60");
    expect(id(60)).toBe("60-90");
    expect(id(90)).toBe("60-90");
    expect(id(90.1)).toBe("over-90");
    expect(id(0)).toBe("under-30");
  });
});
