import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readGoal, type SavedGoal, writeGoal } from "./ftpGoal.js";
import { generateDueWeeks } from "./planWorkouts.js";

const today = "2030-01-12";
const goal: SavedGoal = {
  targetFtp: 280,
  weeks: 4,
  outline: [
    {
      week: 1,
      start: "2030-01-14",
      targetLoad: 400,
      emphasis: "build",
      retest: false,
      z4plusShare: 0.05,
    },
    {
      week: 2,
      start: "2030-01-21",
      targetLoad: 400,
      emphasis: "build",
      retest: false,
      z4plusShare: 0.05,
    },
  ],
};

const stubStorage = () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
};
const openLibrary = async () => {
  const library = await Library.open(memoryLibraryStore(), () =>
    Math.random().toString(),
  );
  await library.setFtp(250);
  return library;
};

afterEach(() => vi.unstubAllGlobals());

describe("1324 the app generates the coming week", () => {
  it("1324-S6 the week is generated once around an occupied day", async () => {
    stubStorage();
    writeGoal(goal);
    const library = await openLibrary();
    await library.planWorkout("2030-01-15", "Mine", "-30m 60%");
    const rideFiles = memoryRideFileStore();
    await generateDueWeeks({ library, rideFiles, today });
    const dates = library.plans.map((p) => p.date);
    expect(library.plans.find((p) => p.date === "2030-01-15")?.name).toBe(
      "Mine",
    );
    expect(dates).toContain("2030-01-14");
    expect(dates.every((d) => d >= "2030-01-14" && d <= "2030-01-20")).toBe(
      true,
    );
    expect(library.workouts.length).toBeGreaterThan(0);
    const count = library.plans.length;
    const workouts = library.workouts.length;
    await generateDueWeeks({ library, rideFiles, today });
    expect(library.plans).toHaveLength(count);
    expect(library.workouts).toHaveLength(workouts);
    expect(readGoal()?.generatedWeeks).toEqual([1]);
  });

  it("1324-S7 generation needs no network", async () => {
    stubStorage();
    writeGoal(goal);
    const fetchSpy = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetchSpy);
    const library = await openLibrary();
    await generateDueWeeks({
      library,
      rideFiles: memoryRideFileStore(),
      today,
    });
    expect(library.plans.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
