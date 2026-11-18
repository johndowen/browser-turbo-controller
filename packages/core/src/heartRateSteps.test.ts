import { describe, expect, it } from "vitest";
import {
  estimatePlanLoad,
  heartRateTargetText,
  mainZone,
  parseWorkout,
  planWorkout,
  type WorkoutStep,
} from "./index.js";
import { tierSegments } from "./soundtrack.js";

const stepsOf = (text: string, thr: number | null = 170): WorkoutStep[] => {
  const parsed = parseWorkout(text, thr);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return [...parsed.workout.steps];
};

const first = (text: string, thr: number | null = 170): WorkoutStep => {
  const [step] = stepsOf(text, thr);
  if (!step) throw new Error("expected a Step");
  return step;
};

const message = (text: string, thr: number | null = 170): string => {
  const parsed = parseWorkout(text, thr);
  if (parsed.ok) throw new Error("expected an error");
  return parsed.errors[0]?.message ?? "";
};

const startOf = (s: WorkoutStep) =>
  s.target.kind === "steady" ? s.target.value : -1;

const targetBpm = (text: string, thr: number | null = 170) =>
  first(text, thr).heartRate?.targetBpm;

const notation = (text: string) => {
  const h = first(text).heartRate;
  return h ? heartRateTargetText(h) : "";
};

describe("Heart-rate Step notation", () => {
  it("a Heart-rate Zone starts at the power Zone with its number", () => {
    const starts = [1, 2, 3, 4].map((z) => startOf(first(`-70m Z${z} HR`)));
    expect(starts).toEqual([50, 65, 83, 98]);
  });

  it("a Heart-rate Zone's target heart rate is the middle of its band", () => {
    expect(first("-70m Z2 HR").heartRate).toMatchObject({
      kind: "zone",
      targetBpm: 145,
    });
  });

  it("a Heart-rate Zone range aims at the middle of the whole range", () => {
    const s = first("-60m Z1-Z2 HR");
    expect(s.heartRate).toMatchObject({ from: 1, to: 2 });
    expect(startOf(s)).toBeCloseTo(54.5, 1);
  });

  it("a percent range of Threshold Heart Rate aims at its middle", () => {
    const s = first("-40m 82-87% LTHR");
    expect(s.heartRate).toMatchObject({ kind: "lthr", targetBpm: 144 });
    expect(startOf(s)).toBeCloseTo(64, 0);
  });

  it("a single percent of Threshold Heart Rate parses", () => {
    expect(first("-40m 85% LTHR").heartRate).toMatchObject({
      from: 85,
      to: 85,
      targetBpm: 145,
    });
  });

  it("a single bpm is its own target and a bpm range aims at its middle", () => {
    expect(targetBpm("-70m 140bpm")).toBe(140);
    expect(targetBpm("-70m 135-145bpm")).toBe(140);
  });

  it("a bpm starts in proportion to its percent of Threshold Heart Rate", () => {
    expect(startOf(first("-70m 150bpm"))).toBeCloseTo(72.6, 0);
    expect(startOf(first("-70m 158bpm"))).toBeCloseTo(85.9, 0);
    expect(startOf(first("-70m 120bpm"))).toBeCloseTo(50.1, 0);
  });

  it("a bpm with no Threshold Heart Rate starts at 65%", () => {
    expect(startOf(first("-70m 120bpm", null))).toBe(65);
  });

  it("Heart-rate Steps parse inside a repeat block", () => {
    const all = stepsOf("Block 2x\n-10m Z2 HR\n-10m 140bpm");
    expect(all).toHaveLength(4);
    expect(all.every((s) => s.heartRate !== undefined)).toBe(true);
    expect(all[2]?.repetition).toEqual({ index: 2, count: 2 });
  });

  it("writes a Heart-rate Step back as notation", () => {
    expect(notation("-60m Z1-Z2 HR")).toBe("Z1-Z2 HR");
    expect(notation("-40m 85% LTHR")).toBe("85% LTHR");
    expect(notation("-70m 135-145bpm")).toBe("135-145bpm");
  });
});

describe("Heart-rate Step refusals", () => {
  it("refuses % HR and offers % LTHR or bpm", () => {
    expect(message("-40m 80% HR")).toMatch(/max heart rate.*LTHR.*bpm/);
  });

  it("refuses a Zone 5 target", () => {
    expect(message("-40m Z5 HR")).toMatch(/Zone 5.*threshold/);
    expect(message("-40m Z4-Z5 HR")).toMatch(/Zone 5/);
    expect(message("-40m 105% LTHR")).toMatch(/Zone 5/);
    expect(message("-40m 175bpm")).toMatch(/Zone 5/);
  });

  it("refuses a heart-rate Ramp", () => {
    expect(message("-40m ramp 130-140bpm")).toMatch(/always steady/);
    expect(message("-40m ramp Z2 HR")).toMatch(/always steady/);
  });

  it("refuses a Heart-rate Step shorter than ten minutes", () => {
    expect(message("-9m Z2 HR")).toMatch(/at least 10 minutes.*power/);
    expect(parseWorkout("-10m Z2 HR").ok).toBe(true);
  });

  it("the not-a-target message names heart-rate targets", () => {
    expect(message("-10m banana")).toMatch(/Z2 HR.*LTHR.*bpm/);
  });
});

describe("Heart-rate Step plan", () => {
  const wattsOf = (text: string, thr: number | null = 170) => {
    const parsed = parseWorkout(text, thr);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    const plan = planWorkout(parsed.workout, 200);
    return { plan, at: (t: number) => plan.watts?.[t] };
  };

  it("gives each Heart-rate Step its starting power in watts, marked as heart rate", () => {
    const { plan, at } = wattsOf(
      "-10m Z1 HR\n-10m Z2 HR\n-10m Z3 HR\n-10m Z4 HR",
    );
    expect(plan.steps.every((s) => s.heartRate)).toBe(true);
    expect([0, 600, 1200, 1800].map(at)).toEqual([100, 130, 166, 196]);
  });

  it("covers % LTHR, bpm, and bpm with no Threshold Heart Rate", () => {
    expect(wattsOf("-10m 85% LTHR").at(0)).toBe(129);
    expect(wattsOf("-10m 158bpm").at(0)).toBeCloseTo(172, 0);
    expect(wattsOf("-10m 120bpm", null).at(0)).toBe(130);
  });

  it("measures Main Zone from the starting power", () => {
    expect(mainZone("-60m Z2 HR", 200)).toBe(mainZone("-60m 65%", 200));
  });
});

describe("Heart-rate Step Load and Energy Tiers", () => {
  it("estimated Load of a Workout with a Heart-rate Step uses its starting power", () => {
    expect(estimatePlanLoad("-60m Z2 HR", 200)).toBe(
      estimatePlanLoad("-60m 65%", 200),
    );
    expect(estimatePlanLoad("-60m Z2 HR", 200)).not.toBeNull();
  });

  it("the Soundtrack's Energy Tiers read the starting power", () => {
    const tiers = (text: string) => {
      const parsed = parseWorkout(text, 170);
      if (!parsed.ok) throw new Error("expected a Workout");
      const plan = planWorkout(parsed.workout, 200);
      const percent = (plan.watts ?? []).map((w) => (w / 200) * 100);
      return tierSegments(percent, plan.durationSeconds).map((s) => s.tier);
    };
    expect(tiers("-10m Z1 HR")).toEqual(tiers("-10m 50%"));
    expect(tiers("-10m Z2 HR")).toEqual(tiers("-10m 65%"));
    expect(tiers("-10m Z3 HR")).toEqual(tiers("-10m 83%"));
    expect(tiers("-10m Z3 HR")).toEqual(["steady"]);
    expect(tiers("-10m Z4 HR")).toEqual(["hard"]);
  });
});
