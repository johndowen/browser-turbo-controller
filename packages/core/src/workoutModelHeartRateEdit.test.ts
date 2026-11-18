import { describe, expect, it } from "vitest";
import {
  formatWorkoutModel,
  parseWorkoutModel,
  setHeartRateTarget,
  setPowerTarget,
  toggleRamp,
  type WorkoutModel,
} from "./index.js";

const model = (text: string): WorkoutModel => {
  const r = parseWorkoutModel(text);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.model;
};
const text = (m: WorkoutModel) => formatWorkoutModel(m);
const roundTrips = (m: WorkoutModel) => expect(model(text(m))).toEqual(m);
const zone2 = { kind: "zone", from: 2, to: 2, targetBpm: null } as const;

describe("Visual mode Heart-rate Steps", () => {
  const base = model("Main\n-10m 60%\n-5m ramp 40-70%\n");
  const first = { item: 0 };

  it("Visual mode offers Power or Heart rate, with a Heart-rate Zone Z1 to Z4, a % of Threshold Heart Rate range, or bpm", () => {
    for (const zone of [1, 2, 3, 4] as const) {
      const edited = setHeartRateTarget(base, first, {
        kind: "zone",
        from: zone,
        to: zone,
        targetBpm: null,
      });
      expect(edited.items[0]).toMatchObject({
        heartRate: { kind: "zone", from: zone },
      });
    }
    const lthr = setHeartRateTarget(base, first, {
      kind: "lthr",
      from: 82,
      to: 87,
      targetBpm: null,
    });
    expect(lthr.items[0]).toMatchObject({ heartRate: { kind: "lthr" } });
    const bpm = setHeartRateTarget(base, first, {
      kind: "bpm",
      from: 140,
      to: 140,
      targetBpm: 140,
    });
    expect(bpm.items[0]).toMatchObject({ heartRate: { kind: "bpm" } });
    expect(setPowerTarget(bpm, first).items[0]).not.toHaveProperty("heartRate");
  });

  it("Heart rate target forms round-trip between Visual mode and Text mode", () => {
    const forms = [
      { kind: "zone", from: 2, to: 2, targetBpm: null },
      { kind: "zone", from: 1, to: 2, targetBpm: null },
      { kind: "lthr", from: 82, to: 87, targetBpm: null },
      { kind: "lthr", from: 85, to: 85, targetBpm: null },
      { kind: "bpm", from: 140, to: 140, targetBpm: 140 },
      { kind: "bpm", from: 135, to: 145, targetBpm: 140 },
    ] as const;
    for (const form of forms) {
      const edited = setHeartRateTarget(base, first, form);
      roundTrips(edited);
      expect(edited.items[0]).toMatchObject({ heartRate: { kind: form.kind } });
    }
  });

  it("choosing Heart rate makes a Ramp steady and a Heart-rate Step cannot become a Ramp", () => {
    const ramp = { item: 1 };
    const edited = setHeartRateTarget(base, ramp, zone2);
    const step = edited.items[1];
    expect(step?.kind === "step" && step.target.kind).toBe("steady");
    expect(toggleRamp(edited, ramp)).toEqual(edited);
    roundTrips(edited);
  });

  it("a Heart-rate Step is at least ten minutes so its text reads back", () => {
    const edited = setHeartRateTarget(model("-5m 60%\n"), first, {
      kind: "bpm",
      from: 140,
      to: 140,
      targetBpm: 140,
    });
    expect(text(edited)).toBe("-10m 140bpm\n");
  });

  it("Power puts a Heart-rate Step back to its starting power", () => {
    const hr = setHeartRateTarget(base, first, zone2);
    expect(text(setPowerTarget(hr, first))).toContain("-10m 65%");
  });

  it("works on a Step inside a repeat", () => {
    const edited = setHeartRateTarget(
      model("3x\n-10m 60%\n-10m 50%\n"),
      { item: 0, inner: 1 },
      zone2,
    );
    roundTrips(edited);
    expect(text(edited)).toContain("-10m Z2 HR");
  });
});
