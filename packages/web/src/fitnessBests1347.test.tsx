import type { FitnessDay, RideBests } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FitnessBody } from "./FitnessView.js";

const day = (n: number): FitnessDay => ({
  date: `2030-01-${String(n).padStart(2, "0")}`,
  load: 50,
  fitness: 10,
  fatigue: 10,
  form: 0,
});
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const render = (n: number, rideBests: RideBests[], weightKg?: number) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={Array.from({ length: n }, (_, i) => day(i + 1))}
        error={null}
        onStartRide={() => {}}
        rideBests={rideBests}
        weightKg={weightKg}
      />,
    ),
  );
const bests: RideBests[] = [
  {
    id: "a",
    startedAt: new Date(2030, 0, 3, 8).getTime(),
    bests: [310, null, null, null],
    outdoor: false,
  },
];

const keptBests = (await import("./keptBests.js").catch(() => undefined)) as
  | typeof import("./keptBests.js")
  | undefined;

describe("1347-S1 power bests across every Ride in the account", () => {
  it("1347-S1 the card shows a best from a Ride older than the range, dated that Ride", () => {
    const old: RideBests = {
      id: "old",
      startedAt: new Date(2029, 5, 15, 8).getTime(),
      bests: [null, null, 340, null],
      outdoor: false,
    };
    const t = render(20, [...bests, old]);
    expect(t).toContain("5 minutes 340 W 15 Jun 2029");
  });
});

const summary = (id: string, days: number) => ({
  id,
  name: id,
  startedAt: Date.UTC(2030, 5, 1) - days * 86_400_000,
  durationSeconds: 1800,
  load: 50,
  plannedLoad: null,
  outdoor: false,
  loadSource: "power" as const,
  averagePower: 200,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

it("1506-S2 account-only Rides are never sent to download", async () => {
  const downloads: string[] = [];
  const input = {
    rides: [],
    accountRides: [summary("far", 200)],
    read: async () => null,
    download: async (id: string) => {
      downloads.push(id);
      return null;
    },
    area: "test-1506-s2",
  };
  const out = await keptBests?.loadAllBests(input);
  expect(downloads).toEqual([]);
  expect(out).toEqual([]);
});
