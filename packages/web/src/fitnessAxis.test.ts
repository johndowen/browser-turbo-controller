import type { FitnessDay } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { dateTicks, gridValues } from "./fitnessAxis.js";

const series = (start: string, n: number): FitnessDay[] =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(`${start}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return {
      date: d.toISOString().slice(0, 10),
      load: 0,
      fitness: 0,
      fatigue: 0,
      form: 0,
    };
  });

describe("Fitness chart axes", () => {
  it("6 weeks gets day labels about a week apart", () => {
    const t = dateTicks(series("2030-01-01", 43), "6 weeks");
    expect(t.map((x) => x.label)).toEqual([
      "8 Jan",
      "15 Jan",
      "22 Jan",
      "29 Jan",
      "5 Feb",
    ]);
  });
  it("next month gets labels for the coming days", () => {
    const t = dateTicks(series("2030-01-10", 31), "next month");
    expect(t[0]?.label).toBe("17 Jan");
  });
  it("longer ranges get month labels, with the year for all", () => {
    const days = series("2029-11-15", 200);
    expect(dateTicks(days, "6 months").map((x) => x.label)).toContain("Dec");
    expect(dateTicks(days, "all").map((x) => x.label)).toContain("Jan 30");
  });
  it("training load gridlines are round numbers from zero", () => {
    expect(gridValues(88)).toEqual([0, 25, 50, 75]);
    expect(gridValues(11)).toEqual([0, 5, 10]);
  });
});
