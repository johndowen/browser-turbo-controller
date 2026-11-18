import type { RideSummary } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DayFigures } from "./FitnessView.js";

const day = {
  date: "2030-01-05",
  load: 50,
  fitness: 12,
  fatigue: 15,
  form: -3,
  zone: "Optimal" as const,
};
const ride = (id: string, name: string): RideSummary => ({
  id,
  name,
  startedAt: 0,
  durationSeconds: 3600,
  load: 80,
  outdoor: false,
  averagePower: 200,
  averageHeartRate: 140,
  distanceMeters: 30000,
  plannedLoad: null,
  loadSource: "power",
  powerGraph: [],
});
const html = (rides: RideSummary[]) =>
  renderToStaticMarkup(
    <DayFigures day={day} isToday={false} tooltip rides={rides} />,
  );

describe("Fitness hover tooltip", () => {
  it("The date, Fitness, Fatigue, Form and zone, and any Ride card, appear in a tooltip over the charts and not above them", () => {
    const h = html([]);
    expect(h).toContain("fitness-tooltip");
    expect(h).toContain("2030-01-05");
    expect(h).toContain("12.0");
    expect(h).toContain("15.0");
    expect(h).toContain("Optimal");
    const r = html([ride("a", "One")]);
    expect(r).toContain("fitness-tooltip");
    expect(r).toContain("One");
  });
  it("a day with two Rides shows both in the tooltip", () => {
    const h = html([ride("a", "One"), ride("b", "Two")]);
    expect(h).toContain("One");
    expect(h).toContain("Two");
  });
});
