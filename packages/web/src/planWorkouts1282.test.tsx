import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeGoal } from "./ftpGoal.js";
import { generatePlanWeek } from "./planWorkouts.js";

const outline = (start: string) => [
  {
    week: 1,
    start,
    targetLoad: 560,
    emphasis: "build" as const,
    retest: false,
    z4plusShare: 0.18,
  },
];
let n = 0;
const open = async (store = memoryLibraryStore()) => {
  const lib = await Library.open(store, () => `id${++n}`);
  await lib.setFtp(250);
  return { store, lib };
};
const run = (lib: Library, today: string) =>
  generatePlanWeek({ library: lib, rideFiles: memoryRideFileStore(), today });

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
});

describe("1282 web", () => {
  it("1282-S7 the next week's Workouts are in the library and on the Calendar", async () => {
    writeGoal({ targetFtp: 270, weeks: 8, outline: outline("2027-01-04") });
    const { lib } = await open();
    expect(await run(lib, "2026-12-30")).toBe(true);
    expect(lib.workouts.length).toBeGreaterThan(0);
    expect(lib.plans.length).toBe(lib.workouts.length);
    for (const p of lib.plans) {
      expect(p.date >= "2027-01-04" && p.date <= "2027-01-10").toBe(true);
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.load).toBeGreaterThan(0);
      expect(lib.workouts.some((w) => w.name === p.name)).toBe(true);
    }
  });
  it("1282-S8 opening again adds no duplicates", async () => {
    writeGoal({ targetFtp: 270, weeks: 8, outline: outline("2027-01-04") });
    const { lib, store } = await open();
    await run(lib, "2026-12-30");
    const before = [lib.workouts.length, lib.plans.length];
    const again = await Library.open(store, () => `id${++n}`);
    expect(await run(again, "2026-12-31")).toBe(false);
    expect([again.workouts.length, again.plans.length]).toEqual(before);
  });
  it("1282-S9 a week more than 7 days away gets nothing", async () => {
    writeGoal({ targetFtp: 270, weeks: 8, outline: outline("2027-01-11") });
    const { lib } = await open();
    expect(await run(lib, "2026-12-30")).toBe(false);
    expect(lib.workouts.length).toBe(0);
    expect(lib.plans.length).toBe(0);
  });
});
