import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { accountPlanLibrary, type PlanChange } from "./accountPlans.js";
import { readGoal, type SavedGoal, writeGoal } from "./ftpGoal.js";
import { generateDueWeeks, generationNotice } from "./planWorkouts.js";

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

describe("1367 generated Workouts go to the account", () => {
  const recorder = (fail = false) => {
    const puts: PlanChange[] = [];
    return {
      puts,
      save: (c: PlanChange) =>
        fail
          ? Promise.reject(new Error("Needs a connection to save"))
          : Promise.resolve(void puts.push(c)),
    };
  };
  const dateOf = (c: PlanChange) => (c.kind === "put" ? c.plan.date : c.date);

  it("1367-S1 generated Workouts are saved to the account, not the device", async () => {
    stubStorage();
    writeGoal(goal);
    const library = await openLibrary();
    const { puts, save } = recorder();
    await generateDueWeeks({
      library,
      rideFiles: memoryRideFileStore(),
      today,
      account: { plans: [], save },
    });
    expect(puts.length).toBeGreaterThan(0);
    expect(puts.every((c) => c.kind === "put")).toBe(true);
    expect(library.plans).toHaveLength(0);
    expect(readGoal()?.generatedWeeks).toEqual([1]);
  });

  it("1367-S1 offline nothing is planned, the week stays due and the card is told", async () => {
    stubStorage();
    writeGoal(goal);
    const library = await openLibrary();
    const rideFiles = memoryRideFileStore();
    await generateDueWeeks({
      library,
      rideFiles,
      today,
      account: { plans: [], save: recorder(true).save },
    });
    expect(library.plans).toHaveLength(0);
    expect(readGoal()?.generatedWeeks ?? []).toEqual([]);
    expect(generationNotice.get()).toBe("Needs a connection to save");
    const online = recorder();
    await generateDueWeeks({
      library,
      rideFiles,
      today,
      account: { plans: [], save: online.save },
    });
    expect(online.puts.length).toBeGreaterThan(0);
    expect(readGoal()?.generatedWeeks).toEqual([1]);
  });

  it("1367-S2 no second Workout on an account-occupied date", async () => {
    stubStorage();
    writeGoal(goal);
    const library = await openLibrary();
    const { puts, save } = recorder();
    await generateDueWeeks({
      library,
      rideFiles: memoryRideFileStore(),
      today,
      account: {
        plans: [
          { date: "2030-01-15", name: "Mine", text: "-30m 60%", load: null },
        ],
        save,
      },
    });
    const dates = puts.map(dateOf);
    expect(dates).not.toContain("2030-01-15");
    expect(dates).toContain("2030-01-14");
  });
});

describe("1367 kept behaviour", () => {
  it("1367-S3 planning by hand saves on a free day and refuses an occupied one", async () => {
    const library = await openLibrary();
    const saved: PlanChange[] = [];
    const planner = accountPlanLibrary(
      library,
      [{ date: "2030-01-15", name: "Mine", text: "-30m 60%", load: null }],
      (c) => Promise.resolve(void saved.push(c)),
    );
    expect((await planner.planWorkout("2030-01-16", "A", "-30m 60%")).ok).toBe(
      true,
    );
    expect(saved).toHaveLength(1);
    const refused = await planner.planWorkout("2030-01-15", "B", "-30m 60%");
    expect(refused.ok).toBe(false);
    expect(saved).toHaveLength(1);
  });

  it("1367-S4 with no account the device library is planned and the week recorded", async () => {
    stubStorage();
    writeGoal(goal);
    const library = await openLibrary();
    await library.planWorkout("2030-01-15", "Mine", "-30m 60%");
    await generateDueWeeks({
      library,
      rideFiles: memoryRideFileStore(),
      today,
    });
    expect(library.plans.some((p) => p.date === "2030-01-14")).toBe(true);
    expect(library.plans.find((p) => p.date === "2030-01-15")?.name).toBe(
      "Mine",
    );
    expect(readGoal()?.generatedWeeks).toEqual([1]);
  });
});

describe("1971 account Workout save", () => {
  it("1971-S1 each Workout is saved to the account before it is planned", async () => {
    stubStorage();
    writeGoal(goal);
    const library = await openLibrary();
    const log: string[] = [];
    await generateDueWeeks({
      library,
      rideFiles: memoryRideFileStore(),
      today,
      account: {
        plans: [],
        save: (c) => {
          if (c.kind === "put")
            log.push(`plan goal-${c.plan.date} ${c.plan.name}`);
          return Promise.resolve();
        },
        saveWorkout: (w) => {
          log.push(`workout ${w.id} ${w.name}`);
          return Promise.resolve();
        },
      },
    });
    expect(log.length).toBeGreaterThanOrEqual(2);
    expect(log.length % 2).toBe(0);
    for (let k = 0; k < log.length / 2; k++) {
      const w = log[2 * k] ?? "";
      expect(w.startsWith("workout ")).toBe(true);
      expect(log[2 * k + 1]).toBe(`plan ${w.slice("workout ".length)}`);
    }
    expect(library.workouts).toHaveLength(0);
    expect(readGoal()?.generatedWeeks).toEqual([1]);
  });

  it("1971-S2 a Workout the account refuses plans nothing and leaves the week due", async () => {
    stubStorage();
    writeGoal(goal);
    const library = await openLibrary();
    const changes: PlanChange[] = [];
    await generateDueWeeks({
      library,
      rideFiles: memoryRideFileStore(),
      today,
      account: {
        plans: [],
        save: (c) => Promise.resolve(void changes.push(c)),
        saveWorkout: () =>
          Promise.reject(new Error("Needs a connection to save")),
      },
    });
    expect(changes).toHaveLength(0);
    expect(readGoal()?.generatedWeeks ?? []).toEqual([]);
    expect(generationNotice.get()).toBe("Needs a connection to save");
  });
});
