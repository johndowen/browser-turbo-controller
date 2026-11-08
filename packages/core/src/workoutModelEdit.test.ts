import { describe, expect, it } from "vitest";
import {
  addCooldown,
  addRamp,
  addRepeat,
  addStep,
  addWarmup,
  deleteBlock,
  duplicateBlock,
  formatWorkoutModel,
  groupStep,
  moveBlock,
  parseWorkoutModel,
  toggleRamp,
  ungroup,
  updateRepeat,
  updateStep,
  type WorkoutModel,
} from "./index.js";

const model = (text: string): WorkoutModel => {
  const r = parseWorkoutModel(text);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.model;
};
const text = (m: WorkoutModel) => formatWorkoutModel(m);
/** A visual edit must survive being written as notation and read back. */
const roundTrips = (m: WorkoutModel) => expect(model(text(m))).toEqual(m);

describe("Visual mode edits", () => {
  const base = model("Main\n-10m 60%\n-5m 250w\n");

  it("adds Steps, Ramps, repeats, warm-up and cool-down that read back", () => {
    for (const add of [addStep, addRamp, addRepeat, addWarmup, addCooldown])
      roundTrips(add(base));
    expect(text(addWarmup(base))).toContain("Warmup\n-10m ramp 40-70%");
    expect(text(addCooldown(base))).toContain("Cooldown\n-5m ramp 70-40%");
  });

  it("edits time and keeps watts Steps in watts and percent Steps in percent", () => {
    const edited = updateStep(
      updateStep(base, { item: 1 }, { durationSeconds: 90 }),
      { item: 0 },
      { durationSeconds: 1200 },
    );
    expect(text(edited)).toBe("Main\n-20m 60%\n-1m30s 250w\n");
    const ramped = toggleRamp(base, { item: 1 });
    expect(text(ramped)).toContain("ramp 250-315w");
    expect(text(toggleRamp(base, { item: 0 }))).toContain("ramp 60-75%");
    expect(text(toggleRamp(toggleRamp(base, { item: 1 }), { item: 1 }))).toBe(
      text(base),
    );
  });

  it("groups a Step into a repeat with a count and ungroups it", () => {
    const grouped = updateRepeat(groupStep(base, 0), 0, { count: 4 });
    expect(text(grouped)).toContain("Main 4x\n-10m 60%");
    roundTrips(grouped);
    expect(text(ungroup(grouped, 0))).toBe(text(base));
  });

  it("moves, duplicates and deletes blocks, inside and outside repeats", () => {
    expect(text(moveBlock(base, { item: 1 }, -1))).toBe(
      "Main\n-5m 250w\n-10m 60%\n",
    );
    expect(moveBlock(base, { item: 0 }, -1)).toEqual(base);
    expect(text(duplicateBlock(base, { item: 0 }))).toBe(
      "Main\n-10m 60%\n-10m 60%\n-5m 250w\n",
    );
    expect(text(deleteBlock(base, { item: 0 }))).toBe("Main\n-5m 250w\n");
    const rep = model("Sets 3x\n-1m 100%\n-1m 50%\n");
    expect(text(deleteBlock(rep, { item: 0, inner: 0 }))).toBe(
      "Sets 3x\n-1m 50%\n",
    );
    expect(text(moveBlock(rep, { item: 0, inner: 0 }, 1))).toBe(
      "Sets 3x\n-1m 50%\n-1m 100%\n",
    );
    expect(
      deleteBlock(deleteBlock(rep, { item: 0, inner: 0 }), {
        item: 0,
        inner: 0,
      }).items,
    ).toEqual([]);
  });
});
