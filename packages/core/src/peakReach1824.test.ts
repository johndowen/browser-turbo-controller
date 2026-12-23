import { describe, expect, it } from "vitest";
import * as core from "./index.js";

const call = (i: unknown): unknown => {
  const f: unknown = Reflect.get(core, "peakReach");
  return typeof f === "function" ? f(i) : undefined;
};
const from = { date: "2026-12-08", fitness: 56.2, fatigue: 65 };
const summer = {
  kind: "peak",
  name: "Summer peak",
  date: "2027-01-03",
  targetFitness: 60,
};
const plan = { holdFitness: 70, goals: [summer] };
const w = (date: string, load: number) => ({
  date,
  name: "x",
  text: "",
  load,
});

describe("1824-S1 the Fitness the Planned Workouts reach by the peak", () => {
  it("1824-S1 steps the days up to the peak date and ignores later rides", () => {
    let f = 56.2;
    const e = Math.exp(-1 / 42);
    const d = new Date(2026, 11, 9);
    while (d <= new Date(2027, 0, 3)) {
      const k = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
      f = f * e + (k === "2026-12-16" ? 80 : 0) * (1 - e);
      d.setDate(d.getDate() + 1);
    }
    const r = call({
      from,
      plan,
      planned: [w("2026-12-16", 80), w("2027-01-05", 200)],
    });
    expect(r).toMatchObject({
      name: "Summer peak",
      date: "2027-01-03",
      target: 60,
    });
    const got = Reflect.get(Object(r), "fitness");
    expect(got).toBeCloseTo(f, 6);
    expect(got.toFixed(1)).toBe("31.5");
  });
});

describe("1824-S2 which peak counts", () => {
  it("1824-S2 gives null without a coming peak with a target, and picks the first", () => {
    expect(call({ from, plan, planned: [] })).not.toBeNull();
    const only = (g: object) => ({ holdFitness: null, goals: [g] });
    expect(
      call({
        from,
        plan: only({ ...summer, date: "2026-12-08" }),
        planned: [],
      }),
    ).toBeNull();
    expect(
      call({
        from,
        plan: only({ kind: "peak", name: "S", date: "2027-01-03" }),
        planned: [],
      }),
    ).toBeNull();
    expect(call({ from, plan: null, planned: [] })).toBeNull();
    const two = {
      holdFitness: null,
      goals: [
        summer,
        {
          kind: "peak",
          name: "Spring race",
          date: "2026-12-20",
          targetFitness: 58,
        },
      ],
    };
    expect(call({ from, plan: two, planned: [] })).toMatchObject({
      name: "Spring race",
    });
  });
});

describe("1829-S1 safePeakFitness", () => {
  it("1829-S1 adds 5 a week, none in every fourth week", async () => {
    const { safePeakFitness } = await import("./peakReach.js");
    const from = { date: "2026-12-08", fitness: 56.2 };
    const at = (d: string) => safePeakFitness(from, d);
    expect(at("2026-12-15")).toBeCloseTo(61.2, 6);
    expect(at("2026-12-29")).toBeCloseTo(71.2, 6);
    expect(at("2027-01-03")).toBeCloseTo(71.2, 6);
    expect(at("2027-01-12")).toBeCloseTo(76.2, 6);
    expect(at("2026-12-11")).toBeCloseTo(56.2 + (5 * 3) / 7, 6);
  });
});
