import { describe, expect, it } from "vitest";
import {
  findStarterWorkout,
  hasHeartRateStep,
  Library,
  mainZone,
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
  ["Recovery with Spin-ups", 2400, 55],
  ["Tempo 3x15", 4500, 83],
  ["Tempo with Surges", 3300, 130],
  ["Sweet Spot Progression", 4500, 94],
  ["Threshold 4x8", 3540, 100],
  ["VO2max 4x8", 3780, 108],
  ["Fast-Start 4x4", 2400, 150],
  ["45-Second Repeats", 2970, 130],
  ["Torque 30s", 2250, 150],
  ["Leg Speed Spin-ups", 2420, 150],
  ["Big-Gear Jumps", 2388, 200],
  ["Power Profile Test: Short", 2830, 200],
];

const THRESHOLD_HEART_RATE = 167;
const POWER_STARTER_COUNT = 62;

const HEART_RATE: readonly (readonly [string, number])[] = [
  ["LT1 Intervals 3x20", 5400],
  ["LT1 Intervals 5x20", 8400],
  ["Zone 2 by Heart Rate", 4500],
  ["Aerobic Benchmark", 2700],
];

describe("Starter Workouts", () => {
  it("there are exactly 66, with unique ids and names", () => {
    expect(STARTER_WORKOUTS).toHaveLength(66);
    expect(new Set(STARTER_WORKOUTS.map((w) => w.id)).size).toBe(66);
    expect(new Set(STARTER_WORKOUTS.map((w) => w.name)).size).toBe(66);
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
      const parsed = parseWorkout(w.text, THRESHOLD_HEART_RATE);
      if (!parsed.ok) throw new Error(w.id);
      const plan = planWorkout(parsed.workout, 100);
      return [
        w.name,
        plan.durationSeconds,
        Math.round(Math.max(...(plan.watts ?? []))),
      ];
    });
    expect(actual.slice(0, POWER_STARTER_COUNT)).toEqual(EXPECTED);
    expect(actual.slice(POWER_STARTER_COUNT).map((a) => [a[0], a[1]])).toEqual(
      HEART_RATE,
    );
    expect(STARTER_WORKOUTS.map((w) => w.text)).toMatchSnapshot();
  });

  it("the four heart-rate Starters parse at Threshold Heart Rate and carry the Heart rate tag", () => {
    const hr = STARTER_WORKOUTS.slice(POWER_STARTER_COUNT);
    expect(hr.map((w) => w.name)).toEqual(HEART_RATE.map((h) => h[0]));
    for (const w of hr) {
      expect(parseWorkout(w.text, THRESHOLD_HEART_RATE).ok, w.id).toBe(true);
      expect(hasHeartRateStep(w.text, THRESHOLD_HEART_RATE), w.id).toBe(true);
    }
    const tagged = STARTER_WORKOUTS.filter((w) =>
      hasHeartRateStep(w.text, THRESHOLD_HEART_RATE),
    );
    expect(tagged.map((w) => w.name)).toEqual(hr.map((w) => w.name));
    expect(hr[0]?.purpose).toContain("estimated");
    expect(hr[0]?.text).toContain("3x\n-20m 86-89% LTHR\n-5m 50%");
    expect(hr[2]?.text).toContain("-60m Z2 HR");
    expect(hr[3]?.text).toContain("-30m Z2 HR");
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

describe("Starter Workout type", () => {
  const INTENDED: Record<string, string> = {
    "Ramp Test": "Z4",
    "20-Minute FTP Test": "Z4",
    "Norwegian 4x4": "Z5",
    "Threshold Surges": "Z4",
    "Sprint Repeats": "Z7",
    "Neuromuscular Sprints": "Z7",
    "Pre-Race Openers": "Z7",
    "Sweet Spot 4x10": "SS",
    "Sweet Spot 3x15": "SS",
    "Sweet Spot 2x20": "SS",
    "Sweet Spot 2x30": "SS",
    "Sweet Spot Ladder": "SS",
  };
  it("Every Starter Workout shows a type that matches its purpose in the approved list on #592", () => {
    for (const [name, type] of Object.entries(INTENDED))
      expect(STARTER_WORKOUTS.find((w) => w.name === name)?.type, name).toBe(
        type,
      );
  });
  const ALL: Record<string, string> = {
    "Recovery Spin": "Z1",
    "Zone 2 Endurance": "Z2",
    "Long Endurance Ride": "Z2",
    "Progressive Endurance": "Z2",
    "Endurance Cadence Pick-ups": "Z2",
    "Endurance with Sprints": "Z2",
    "Fatigue Resistance": "Z2",
    "Tempo 2x20": "Z3",
    "Tempo 1x60": "Z3",
    "Sweet Spot 4x10": "SS",
    "Sweet Spot 3x15": "SS",
    "Sweet Spot 2x20": "SS",
    "Sweet Spot 2x30": "SS",
    "Over-Unders 3x12": "Z4",
    "Long Over-Unders": "Z4",
    "Sweet Spot Ladder": "SS",
    "Threshold 2x20": "Z4",
    "Threshold 3x10": "Z4",
    "Cruise Intervals": "Z4",
    "Threshold 1x30": "Z4",
    "Threshold Ladder": "Z4",
    "Threshold Surges": "Z4",
    "20-Minute FTP Test": "Z4",
    "Ramp Test": "Z4",
    "Norwegian 4x4": "Z5",
    "VO2max 5x5": "Z5",
    "VO2max 3x8": "Z5",
    "Billat 30/30": "Z5",
    "Rønnestad 30/15": "Z5",
    "40/20s": "Z5",
    "Tabata 20/10": "Z5",
    "15/15 Micro-Intervals": "Z5",
    "Descending Pyramid": "Z5",
    "1-Minute Repeats": "Z6",
    "Anaerobic Capacity": "Z6",
    "Sprint Repeats": "Z7",
    "Standing Starts": "Z7",
    "Neuromuscular Sprints": "Z7",
    "Pyramid Intervals": "Z6",
    "Race Surges": "Z6",
    "Crit Simulation": "Z6",
    "Breakaway Simulation": "Z4",
    "Low Cadence Strength": "Z3",
    "Big Gear Hill Repeats": "Z4",
    "High Cadence Drills": "Z2",
    "Single-Leg Drills": "Z2",
    "Climb Simulation": "Z4",
    "Seated-Standing Climbs": "Z4",
    "Pre-Race Openers": "Z7",
    "Taper Tune-Up": "Z4",
    "Recovery with Spin-ups": "Z1",
    "Tempo 3x15": "Z3",
    "Tempo with Surges": "Z3",
    "Sweet Spot Progression": "SS",
    "Threshold 4x8": "Z4",
    "VO2max 4x8": "Z5",
    "Fast-Start 4x4": "Z5",
    "45-Second Repeats": "Z6",
    "Torque 30s": "Z6",
    "Leg Speed Spin-ups": "Z7",
    "Big-Gear Jumps": "Z7",
    "Power Profile Test: Short": "Z6",
    "LT1 Intervals 3x20": "Z2",
    "LT1 Intervals 5x20": "Z2",
    "Zone 2 by Heart Rate": "Z2",
    "Aerobic Benchmark": "Z2",
  };
  it("A test fails if a Starter Workout's type is changed without the intended type being named", () => {
    expect(
      Object.fromEntries(STARTER_WORKOUTS.map((w) => [w.name, w.type])),
    ).toEqual(ALL);
  });
});

describe("1237 kept Starters", () => {
  const NEW_NAMES = new Set(EXPECTED.slice(50, 62).map((e) => e[0]));
  const existing = STARTER_WORKOUTS.filter((w) => !NEW_NAMES.has(w.name));
  const planned = (text: string) => {
    const p = parseWorkout(text, THRESHOLD_HEART_RATE);
    if (!p.ok) throw new Error(text);
    return planWorkout(p.workout, 100);
  };

  it("1237-S14 the 54 existing Starters keep their name, length and peak", () => {
    expect(existing).toHaveLength(54);
    const rows = existing.map((w) => {
      const plan = planned(w.text);
      return [
        w.name,
        plan.durationSeconds,
        Math.round(Math.max(...(plan.watts ?? []))),
      ];
    });
    const power = EXPECTED.filter((e) => !NEW_NAMES.has(e[0]));
    expect(power).toHaveLength(50);
    expect(rows.slice(0, 50)).toEqual(power);
    expect(rows.slice(50).map((r) => [r[0], r[1]])).toEqual(HEART_RATE);
  });

  it("1237-S15 the existing Starter texts are in the snapshot and unchanged in order", () => {
    expect(existing).toHaveLength(54);
    expect(existing.map((w) => w.text)).toEqual(
      STARTER_WORKOUTS.filter((w) => !NEW_NAMES.has(w.name)).map((w) => w.text),
    );
  });

  it("1237-S16 the four heart-rate Starters are the only ones with a heart-rate step", () => {
    const hr = existing.slice(50);
    expect(hr.map((w) => w.name)).toEqual(HEART_RATE.map((h) => h[0]));
    for (const w of hr) {
      expect(parseWorkout(w.text, THRESHOLD_HEART_RATE).ok, w.id).toBe(true);
    }
    const tagged = STARTER_WORKOUTS.filter((w) =>
      hasHeartRateStep(w.text, THRESHOLD_HEART_RATE),
    );
    expect(tagged.map((w) => w.name)).toEqual(hr.map((w) => w.name));
    expect(hr[0]?.purpose).toContain("estimated");
    expect(hr[0]?.text).toContain("3x\n-20m 86-89% LTHR\n-5m 50%");
  });

  it("1237-S17 every Starter parses, has a Main Zone and load, labels recoveries and is frozen", async () => {
    for (const w of STARTER_WORKOUTS) {
      expect(parseWorkout(w.text, THRESHOLD_HEART_RATE).ok, w.id).toBe(true);
      expect(mainZone(w.text, 100, THRESHOLD_HEART_RATE), w.id).not.toBeNull();
      expect(summariseStarter(w).load, w.id).toBeGreaterThan(0);
      for (const st of planned(w.text).steps) {
        if (st.recovery) expect(st.label, w.id).toBe("Recovery");
      }
      expect(Object.isFrozen(w), w.id).toBe(true);
    }
    expect(Object.isFrozen(STARTER_WORKOUTS)).toBe(true);
    const library = await Library.open(memoryLibraryStore(), () => "x");
    for (const w of STARTER_WORKOUTS) {
      expect((await library.update(w.id, "Hacked", "-1m 50%")).ok, w.id).toBe(
        false,
      );
    }
  });

  it("1237-S18 the Main Zone of a Starter is unchanged by the new Starters", () => {
    const first = STARTER_WORKOUTS[0];
    if (!first) throw new Error("no Starter Workouts");
    expect(mainZone(first.text, 100)?.id).toBe("Z1");
  });
});
