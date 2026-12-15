import { expect, it } from "vitest";
import type { RideSummary } from "./analysis.js";
import { trainingBaseline } from "./trainingBaseline.js";

const startedAt = new Date("2026-12-14T00:30:00").getTime();
const summary = (id: string): RideSummary => ({
  id,
  name: id,
  startedAt,
  durationSeconds: 60,
  load: 10,
  plannedLoad: null,
  loadSource: "power",
  outdoor: false,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const run = (ftp: number | null) =>
  trainingBaseline({
    rides: [
      { summary: summary("a"), lines: null, stored: { "200": 60, "100": 120 } },
      { summary: summary("b"), lines: null, stored: "none" },
      { summary: summary("c"), lines: null, stored: "pending" },
    ],
    ftp,
    today: "2026-12-16",
  });

it("1400-S1 scores stored bands by their lower watt as a percent of FTP", () => {
  const week = run(200).weeks[5];
  expect(week?.zones?.[3]).toBe(60);
  expect(week?.zones?.[0]).toBe(120);
  expect(week?.noPower).toBe(1);
  expect(week?.powered).toBe(1);
  expect(week?.load).toBe(30);
});

it("1400-S4 keeps Load and no zones without an FTP", () => {
  const week = trainingBaseline({
    rides: ["a", "b", "c"].map((id) => ({
      summary: summary(id),
      lines: [],
    })),
    ftp: null,
    today: "2026-12-16",
  }).weeks[5];
  expect(week?.zones).toBeUndefined();
  expect(week?.load).toBe(30);
});
