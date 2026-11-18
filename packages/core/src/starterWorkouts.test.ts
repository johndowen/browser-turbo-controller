import { describe, expect, it } from "vitest";
import {
  findStarterWorkout,
  Library,
  memoryLibraryStore,
  parseWorkout,
  planWorkout,
  STARTER_WORKOUTS,
  summariseStarter,
} from "./index.js";

const EXPECTED: readonly (readonly [string, number, number])[] = [
  ["Recovery Spin", 2400, 50],
  ["Zone 2 Endurance", 6300, 65],
  ["Long Endurance Ride", 11700, 65],
  ["Progressive Endurance", 4500, 80],
  ["Endurance Cadence Pick-ups", 4500, 65],
  ["Endurance with Sprints", 4500, 200],
  ["Fatigue Resistance", 10500, 98],
  ["Tempo 2x20", 3900, 83],
  ["Tempo 1x60", 4500, 83],
  ["Sweet Spot 4x10", 4020, 91],
  ["Sweet Spot 3x15", 4320, 91],
  ["Sweet Spot 2x20", 3900, 91],
  ["Sweet Spot 2x30", 5100, 91],
  ["Over-Unders 3x12", 3660, 105],
  ["Long Over-Unders", 3600, 105],
  ["Sweet Spot Ladder", 4200, 91],
  ["Threshold 2x20", 3900, 98],
  ["Threshold 3x10", 3600, 100],
  ["Cruise Intervals", 3000, 100],
  ["Threshold 1x30", 2700, 98],
  ["Threshold Ladder", 3300, 100],
  ["Threshold Surges", 3300, 120],
  ["20-Minute FTP Test", 2400, 120],
  ["Ramp Test", 1740, 154],
  ["Norwegian 4x4", 2580, 105],
  ["VO2max 5x5", 3900, 113],
  ["VO2max 3x8", 3240, 108],
  ["Billat 30/30", 2400, 120],
  ["Rønnestad 30/15", 3015, 125],
  ["40/20s", 2940, 120],
  ["Tabata 20/10", 1140, 200],
  ["15/15 Micro-Intervals", 2400, 130],
  ["Descending Pyramid", 2280, 120],
  ["1-Minute Repeats", 2100, 125],
  ["Anaerobic Capacity", 3300, 150],
  ["Sprint Repeats", 2940, 200],
  ["Standing Starts", 2040, 200],
  ["Neuromuscular Sprints", 2016, 200],
  ["Pyramid Intervals", 2580, 113],
  ["Race Surges", 1500, 150],
  ["Crit Simulation", 4500, 200],
  ["Breakaway Simulation", 2700, 105],
  ["Low Cadence Strength", 3600, 85],
  ["Big Gear Hill Repeats", 3060, 100],
  ["High Cadence Drills", 2100, 65],
  ["Single-Leg Drills", 2340, 65],
  ["Climb Simulation", 4500, 93],
  ["Seated-Standing Climbs", 3780, 98],
  ["Pre-Race Openers", 1620, 200],
  ["Taper Tune-Up", 2370, 200],
];

describe("Starter Workouts", () => {
  it("there are exactly 50, with unique ids and names", () => {
    expect(STARTER_WORKOUTS).toHaveLength(50);
    expect(new Set(STARTER_WORKOUTS.map((w) => w.id)).size).toBe(50);
    expect(new Set(STARTER_WORKOUTS.map((w) => w.name)).size).toBe(50);
    expect(findStarterWorkout("starter-endurance-30")).toBeUndefined();
  });

  it("every one has a purpose, parses, and has a warm-up and a cool-down", () => {
    for (const w of STARTER_WORKOUTS) {
      expect(w.purpose.length, w.id).toBeGreaterThan(10);
      const parsed = parseWorkout(w.text);
      expect(parsed.ok, w.id).toBe(true);
      expect(w.text, w.id).toMatch(/^Warm-up\n/);
      expect(w.text, w.id).toMatch(/Cool-down\n[^\n]+\n+$/);
      const summary = summariseStarter(w);
      expect(summary.durationSeconds, w.id).toBeGreaterThan(0);
      expect(summary.load, w.id).toBeGreaterThan(0);
    }
  });

  it("every one keeps its name, total length, peak intensity and Steps", () => {
    const actual = STARTER_WORKOUTS.map((w) => {
      const parsed = parseWorkout(w.text);
      if (!parsed.ok) throw new Error(w.id);
      const plan = planWorkout(parsed.workout, 100);
      return [
        w.name,
        plan.durationSeconds,
        Math.round(Math.max(...(plan.watts ?? []))),
      ];
    });
    expect(actual).toEqual(EXPECTED);
    expect(STARTER_WORKOUTS.map((w) => w.text)).toMatchSnapshot();
  });

  it("lengths run from about 20 minutes to over 3 hours", () => {
    const minutes = STARTER_WORKOUTS.map(
      (w) => summariseStarter(w).durationSeconds / 60,
    );
    expect(Math.min(...minutes)).toBeLessThanOrEqual(45);
    expect(Math.max(...minutes)).toBeGreaterThan(180);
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
