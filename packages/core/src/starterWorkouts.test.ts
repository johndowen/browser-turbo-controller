// Behaviour tests for Starter Workouts, through the core seam.
import { describe, expect, it } from "vitest";
import {
  findStarterWorkout,
  Library,
  memoryLibraryStore,
  parseWorkout,
  STARTER_GOALS,
  STARTER_LENGTHS,
  STARTER_WORKOUTS,
  startersByGoal,
  startersByLength,
  summariseStarter,
} from "./index.js";

describe("Starter Workouts", () => {
  it("there are 15 to 20, covering every goal and every length", () => {
    expect(STARTER_WORKOUTS.length).toBeGreaterThanOrEqual(15);
    expect(STARTER_WORKOUTS.length).toBeLessThanOrEqual(20);
    for (const goal of STARTER_GOALS)
      expect(startersByGoal(goal).length).toBeGreaterThan(0);
    for (const length of STARTER_LENGTHS)
      expect(startersByLength(length).length).toBeGreaterThan(0);
    expect(new Set(STARTER_WORKOUTS.map((w) => w.id)).size).toBe(
      STARTER_WORKOUTS.length,
    );
  });

  it("every one parses, lasts its length, and has an estimated Load", () => {
    for (const w of STARTER_WORKOUTS) {
      expect(parseWorkout(w.text).ok, w.id).toBe(true);
      const summary = summariseStarter(w);
      expect(summary.durationSeconds, w.id).toBe(w.length * 60);
      expect(summary.load, w.id).toBeGreaterThan(0);
    }
  });

  it("lists by goal and by length", () => {
    expect(startersByGoal("VO2").every((w) => w.goal === "VO2")).toBe(true);
    expect(startersByLength(90).every((w) => w.length === 90)).toBe(true);
    const total = STARTER_GOALS.flatMap((g) => startersByGoal(g)).length;
    expect(total).toBe(STARTER_WORKOUTS.length);
  });

  it("harder goals carry more Load at the same length", () => {
    const load = (id: string) => {
      const w = findStarterWorkout(id);
      if (!w) throw new Error(id);
      return summariseStarter(w).load;
    };
    expect(load("starter-threshold-60")).toBeGreaterThan(
      load("starter-recovery-60"),
    );
  });

  it("a saved copy is an ordinary, independent Workout in the Library", async () => {
    let n = 0;
    const library = await Library.open(memoryLibraryStore(), () => `id-${++n}`);
    const starter = STARTER_WORKOUTS[0];
    if (!starter) throw new Error("no Starter Workouts");
    const saved = await library.saveStarterWorkout(starter.id);
    expect(saved).toMatchObject({ name: starter.name, text: starter.text });
    expect(saved?.id).not.toBe(starter.id);
    expect(library.workouts).toEqual([saved]);

    const edited = await library.update(saved?.id ?? "", "Mine", "-10m 60%");
    expect(edited.ok).toBe(true);
    expect(findStarterWorkout(starter.id)).toEqual(starter);

    await library.delete(saved?.id ?? "");
    expect(findStarterWorkout(starter.id)).toEqual(starter);
    expect(await library.saveStarterWorkout("nope")).toBeNull();
  });

  it("cannot be edited or deleted: the Library refuses their ids", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "x");
    const starter = STARTER_WORKOUTS[0];
    if (!starter) throw new Error("no Starter Workouts");
    expect((await library.update(starter.id, "Hacked", "-1m 50%")).ok).toBe(
      false,
    );
    expect(Object.isFrozen(STARTER_WORKOUTS)).toBe(true);
    expect(Object.isFrozen(starter)).toBe(true);
    expect(library.workouts).toEqual([]);
  });
});
