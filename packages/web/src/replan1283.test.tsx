import {
  buildOutline,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  planBaselineLoad,
  planZ4Share,
  type RideFileStore,
  type TrainingBaseline,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readGoal, type SavedGoal, setFtpGoal, writeGoal } from "./ftpGoal.js";
import { GoalWeekLabel } from "./GoalWeekLabel.js";
import { generateDueWeeks } from "./planWorkouts.js";

const starts = [
  "2030-01-14",
  "2030-01-21",
  "2030-01-28",
  "2030-02-04",
  "2030-02-11",
  "2030-02-18",
];
const planned = (n: number, load: number, recovery = false) => ({
  week: n,
  start: starts[n - 1] ?? "",
  targetLoad: load,
  emphasis: recovery ? ("recovery with retest" as const) : ("build" as const),
  retest: recovery,
  z4plusShare: 0.05,
});
const goalOf = (loads: number[]): SavedGoal => ({
  targetFtp: 280,
  weeks: loads.length,
  outline: loads.map((l, i) =>
    planned(i + 1, l, (i + 1) % 4 === 0 || i + 1 === loads.length),
  ),
});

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
const storeWith = (rides: Record<string, { day: string; load: number }>) => {
  const base = memoryRideFileStore();
  const store: RideFileStore = {
    ...base,
    ids: async () => Object.keys(rides),
    summary: async (id: string) => {
      const r = rides[id];
      if (!r) return null;
      const [y = 0, m = 1, d = 1] = r.day.split("-").map(Number);
      return {
        name: id,
        startedAt: new Date(y, m - 1, d, 10).getTime(),
        durationSeconds: 3600,
        load: r.load,
        plannedLoad: null,
        outdoor: false,
        loadSource: "power",
        averagePower: null,
        averageHeartRate: null,
        distanceMeters: null,
        powerGraph: [],
      };
    },
  };
  return store;
};
const week2Load = (library: Library) =>
  library.plans
    .filter((p) => p.date >= "2030-01-21" && p.date <= "2030-01-27")
    .reduce((t, p) => t + (p.load ?? 0), 0);

afterEach(() => vi.unstubAllGlobals());

describe("1283 the app rebuilds the plan from what was ridden", () => {
  it("1283-S3 week 2's Workouts and goal label follow the rebuilt target", async () => {
    stubStorage();
    writeGoal(goalOf([560, 594, 630, 400]));
    const library = await openLibrary();
    const rideFiles = storeWith({ a: { day: "2030-01-16", load: 420 } });
    await generateDueWeeks({ library, rideFiles, today: "2030-01-14" });
    const before = week2Load(library);
    expect(before).toBeGreaterThan(0);
    await generateDueWeeks({ library, rideFiles, today: "2030-01-21" });
    const w2 = readGoal()?.outline.find((w) => w.week === 2);
    expect(w2?.targetLoad).toBeLessThan(560 * 1.06);
    expect(week2Load(library)).toBeLessThan(before);
    const html = renderToStaticMarkup(<GoalWeekLabel weekStart="2030-01-21" />);
    expect(html).toContain(
      `Goal week 2: target load ${Math.round(w2?.targetLoad ?? 0)}`,
    );
    expect(html).toContain("Week 1 came in under plan (420 of 560)");
  });

  it("1283-S7 the Rider's own Workout stays and generated ones are replaced", async () => {
    stubStorage();
    writeGoal(goalOf([560, 594, 630, 400]));
    const library = await openLibrary();
    await library.planWorkout("2030-01-26", "Mine", "-30m 60%");
    const rideFiles = storeWith({ a: { day: "2030-01-16", load: 420 } });
    await generateDueWeeks({ library, rideFiles, today: "2030-01-14" });
    const first = library.plans.filter(
      (p) =>
        p.date >= "2030-01-21" &&
        p.date !== "2030-01-26" &&
        p.date <= "2030-01-27",
    );
    expect(first.length).toBeGreaterThan(0);
    await generateDueWeeks({ library, rideFiles, today: "2030-01-21" });
    expect(library.plans.find((p) => p.date === "2030-01-26")).toMatchObject({
      name: "Mine",
      text: "-30m 60%",
    });
    const after = library.plans.filter(
      (p) =>
        p.date >= "2030-01-21" &&
        p.date !== "2030-01-26" &&
        p.date <= "2030-01-27",
    );
    expect(after.map((p) => p.text)).not.toEqual(first.map((p) => p.text));
  });

  it("1283-S8 opening in week 4 rebuilds once from week 3 and only later weeks change", async () => {
    stubStorage();
    const original = goalOf([400, 424, 450, 300, 480, 290]);
    writeGoal(original);
    const library = await openLibrary();
    const rideFiles = storeWith({ a: { day: "2030-01-30", load: 300 } });
    await generateDueWeeks({ library, rideFiles, today: "2030-02-06" });
    const rebuilt = readGoal();
    expect(rebuilt?.outline.slice(0, 4)).toEqual(original.outline.slice(0, 4));
    expect(rebuilt?.outline[4]?.targetLoad).not.toBe(480);
    expect(rebuilt?.outline[4]?.targetLoad).toBeLessThanOrEqual(300 * 1.06);
    const once = JSON.stringify(rebuilt?.outline);
    await generateDueWeeks({ library, rideFiles, today: "2030-02-06" });
    expect(JSON.stringify(readGoal()?.outline)).toBe(once);
  });

  it("1283-S9 setFtpGoal builds the same outline as buildOutline", () => {
    stubStorage();
    const wk = {
      start: "x",
      load: 500,
      noPower: 0,
      notAvailable: 0,
      zones: [100, 0, 0, 16, 0, 0, 0],
      bands: { z1z2: 100, z3: 0, z4plus: 16 },
    };
    const baseline: TrainingBaseline = {
      hasFtp: true,
      weeks: [wk, wk, wk, wk, wk, wk],
      total: wk,
    };
    const result = setFtpGoal({
      ftp: 250,
      targetFtp: 255,
      weeks: 8,
      baseline,
      fitness: 40,
      today: "2030-01-14",
    });
    const expected = buildOutline({
      baselineLoad: planBaselineLoad(baseline),
      fitness: 40,
      z4Share: planZ4Share(baseline),
      weeks: 8,
      today: "2030-01-14",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.goal.outline).toEqual(expected);
      expect(result.goal.outline).toHaveLength(8);
      expect(result.goal.outline.at(-1)?.retest).toBe(true);
    }
  });

  it("1283-S10 with no ended week the outline is unchanged", async () => {
    stubStorage();
    const original = goalOf([400, 424, 450, 300]);
    writeGoal(original);
    const library = await openLibrary();
    await generateDueWeeks({
      library,
      rideFiles: storeWith({}),
      today: "2030-01-12",
    });
    expect(readGoal()?.outline).toEqual(original.outline);
    expect(readGoal()?.generatedWeeks).toEqual([1]);
  });

  it("1283-S11 a rebuild makes no network request", async () => {
    stubStorage();
    writeGoal(goalOf([560, 594, 630, 400]));
    const fetchSpy = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetchSpy);
    const library = await openLibrary();
    const rideFiles = storeWith({ a: { day: "2030-01-16", load: 420 } });
    await generateDueWeeks({ library, rideFiles, today: "2030-01-21" });
    expect(readGoal()?.outline).toHaveLength(4);
    expect(await rideFiles.ids()).toEqual(["a"]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
