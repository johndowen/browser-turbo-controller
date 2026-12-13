import {
  type RideSummary,
  type TrainingBaseline,
  trainingBaseline,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FitnessBody } from "./FitnessView.js";

const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const start = new Date("2026-12-14T00:00:00").setHours(10, 0, 0, 0);
const samples = (n: number, power: number | null, from: number) =>
  Array.from({ length: n }, (_, i) => ({
    ts: from + i * 1000,
    power,
    heartRate: null,
    cadence: null,
    speed: null,
    distance: null,
  }));
const day = (id: string, load: number): RideSummary => ({
  id,
  name: id,
  startedAt: start,
  durationSeconds: 60,
  load,
  plannedLoad: null,
  loadSource: "power",
  outdoor: true,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const outdoor = (id: string, s: unknown[]) => [
  JSON.stringify({
    type: "outdoor-ride",
    ts: 1,
    ride: { identity: id, startedAt: start, samples: s, summary: {}, load: {} },
  }),
];
const sum = (id: string, load: number) => day(id, load);
const baselineOf = (ftp: number | null): TrainingBaseline =>
  trainingBaseline({
    rides: [
      {
        summary: sum("outdoor:a", 25),
        lines: outdoor("a", [
          ...samples(60, 100, start),
          ...samples(60, 140, start + 60_000),
          ...samples(60, 200, start + 120_000),
          ...samples(10, 400, start + 180_000),
        ]),
      },
      {
        summary: sum("outdoor:b", 0),
        lines: outdoor("b", samples(10, null, start)),
      },
    ],
    ftp,
    today: "2026-12-16",
  });
const render = (b: TrainingBaseline) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={Array.from({ length: 20 }, (_, i) => ({
          date: `2030-01-${String(i + 1).padStart(2, "0")}`,
          load: 50,
          fitness: 10,
          fatigue: 10,
          form: 0,
        }))}
        error={null}
        onStartRide={() => {}}
        baseline={b}
      />,
    ),
  );

it("1299-S10 shows 6 week rows with load, zone and band times and a totals row", () => {
  const t = render(baselineOf(200));
  expect(t).toContain("6-week total");
  expect(t.match(/2026-1[12]-\d\d/g)).toHaveLength(6);
  expect(t).toContain(
    "2026-12-14 25 1:00 1:00 0:00 1:00 0:00 0:00 0:10 2:00 0:00 1:10 1 0",
  );
  expect(t).toContain("6-week total 25 1:00 1:00 0:00 1:00 0:00 0:00 0:10");
});

it("1299-S11 with no FTP load shows, zone times do not, and the screen says why", () => {
  const t = render(baselineOf(null));
  expect(t).toContain("Zone times need an FTP");
  expect(t).toContain("2026-12-14 25 1 0");
  expect(t).not.toContain("0:00");
});

const { loadBaseline } = await import("./loadBaseline.js").catch(() => ({
  loadBaseline: undefined,
}));
const { downloadRideFile } = await import("./ridesSync.js");

const store = (files: Record<string, string[]>) => ({
  read: async (id: string) => files[id] ?? [],
});
const A = outdoor("a", samples(60, 200, start));
const B = outdoor("b", samples(120, 100, start));
const account = [
  day("outdoor:a", 20),
  day("outdoor:b", 15),
  day("outdoor:c", 12),
];
const week = (b: TrainingBaseline | undefined) => b?.weeks[5];

it("1299-S7 the account FTP decides the zones, not the library FTP", async () => {
  const b = await loadBaseline?.({
    rideFiles: store({ "outdoor:a": A }),
    rides: [day("outdoor:a", 20)],
    accountRides: [],
    downloadRide: undefined,
    ftp: 200,
    today: "2026-12-16",
  });
  expect(week(b)?.zones?.[3]).toBe(60);
  expect(week(b)?.zones?.[2]).toBe(0);
});

it("1299-S8 account Rides are downloaded once each and a 404 counts as not available", async () => {
  const asked: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    asked.push(url);
    return url.endsWith("id=outdoor%3Ab")
      ? new Response(JSON.stringify({ lines: B }))
      : new Response("", { status: 404 });
  };
  const b = await loadBaseline?.({
    rideFiles: store({ "outdoor:a": A }),
    rides: [day("outdoor:a", 20)],
    accountRides: account,
    downloadRide: downloadRideFile(async () => "t", fetcher),
    ftp: 200,
    today: "2026-12-16",
  });
  expect(week(b)?.load).toBe(47);
  expect(week(b)?.zones?.[3]).toBe(60);
  expect(week(b)?.zones?.[0]).toBe(120);
  expect(week(b)?.notAvailable).toBe(1);
  expect(asked.some((u) => u.includes("outdoor%3Aa"))).toBe(false);
});

it("1299-S9 offline, the device Ride still counts and the others are not available", async () => {
  const fetcher: typeof fetch = async () => {
    throw new Error("offline");
  };
  const b = await loadBaseline?.({
    rideFiles: store({ "outdoor:a": A }),
    rides: [day("outdoor:a", 20)],
    accountRides: account,
    downloadRide: downloadRideFile(async () => "t", fetcher),
    ftp: 200,
    today: "2026-12-16",
  });
  expect(week(b)?.zones?.[3]).toBe(60);
  expect(week(b)?.notAvailable).toBe(2);
  expect(week(b)?.load).toBe(47);
});

it("1299-S12 working out the baseline leaves the stored Ride File lines unchanged", async () => {
  const files = { "outdoor:a": [...A] };
  const before = JSON.stringify(files);
  await loadBaseline?.({
    rideFiles: store(files),
    rides: [day("outdoor:a", 20)],
    accountRides: [],
    downloadRide: undefined,
    ftp: 200,
    today: "2026-12-16",
  });
  expect(loadBaseline).toBeDefined();
  expect(JSON.stringify(files)).toBe(before);
});
