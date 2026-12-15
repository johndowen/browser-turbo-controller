import type { RideSummary, TrainingBaseline } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FitnessBody } from "./FitnessView.js";

const loader = await import("./loadBaseline.js").catch(() => undefined);
const sync = await import("./ridesSync.js").catch(() => undefined);

const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const today = "2026-12-16";
const at = (day: string, h: number, m = 0) =>
  new Date(`${day}T00:00:00`).setHours(h, m, 0, 0);
const ride = (id: string, startedAt: number, load: number): RideSummary => ({
  id,
  name: id,
  startedAt,
  durationSeconds: 180,
  load,
  plannedLoad: null,
  loadSource: "power",
  outdoor: false,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const withPower = (id: string, bands: Record<string, number>) => ({
  id,
  hasPower: true,
  powerBands: bands,
});
const noPower = (id: string) => ({ id, hasPower: false, powerBands: {} });
const days = Array.from({ length: 20 }, (_, i) => ({
  date: `2030-01-${String(i + 1).padStart(2, "0")}`,
  load: 50,
  fitness: 10,
  fatigue: 10,
  form: 0,
}));
const view = (baseline: TrainingBaseline | undefined, fillPending = false) =>
  text(
    renderToStaticMarkup(
      <FitnessBody
        series={days}
        error={null}
        onStartRide={() => {}}
        baseline={baseline ?? null}
        fillPending={fillPending}
      />,
    ),
  );
const build = (
  accountRides: RideSummary[],
  results: ReturnType<typeof withPower>[],
  ftp: number | null,
  extra: { rides?: RideSummary[]; fillPending?: boolean } = {},
) =>
  loader?.baselineFromAccount({
    rides: extra.rides ?? [],
    accountRides,
    results,
    fillPending: extra.fillPending ?? false,
    ftp,
    today,
  });

describe("1400 six-week table reads the account", () => {
  const rides = [
    ride("a", at("2026-12-14", 0, 30), 40),
    ride("b", at("2026-12-07", 10), 30),
    ride("c", at("2026-11-30", 10), 20),
  ];
  const results = [
    withPower("a", { "200": 60, "100": 120 }),
    withPower("b", { "200": 10 }),
    withPower("c", { "100": 10 }),
  ];

  it("1400-S1 shows zone times from one account request and counts a Monday 00:30 Ride in its week", async () => {
    const requests: string[] = [];
    const fake: typeof fetch = async (url) => {
      requests.push(String(url));
      return Response.json({ rides: results });
    };
    const loaded = await sync?.fetchAccountBands?.(async () => "t", fake)();
    expect(requests).toEqual(["/api/records-rides?bands=1"]);
    const b = build(rides, [...(loaded ?? [])], 200, {
      rides: rides.slice(0, 1),
    });
    const t = view(b);
    const thisWeek = b?.weeks[5];
    expect(thisWeek?.zones?.[3]).toBe(60);
    expect(thisWeek?.zones?.[0]).toBe(120);
    expect(thisWeek?.load).toBe(40);
    expect(b?.total.load).toBe(90);
    expect(t).toContain("2026-12-14 40");
    expect(t).toMatch(/2026-12-14 40 2:00 0:00 0:00 1:00/);
    const at263 = build(rides, [withPower("a", { "145": 60 })], 263);
    expect(at263?.weeks[5]?.zones?.[0]).toBe(60);
  });

  it("1400-S2 rescores a past week from the same stored bands when FTP changes", () => {
    const only = rides.slice(1, 2);
    const one = [withPower("b", { "200": 60 })];
    expect(build(only, one, 200)?.weeks[4]?.zones?.[3]).toBe(60);
    const after = build(only, one, 250);
    expect(after?.weeks[4]?.zones?.[2]).toBe(60);
    expect(after?.weeks[4]?.zones?.[3]).toBe(0);
  });

  it("1400-S3 names Rides with no power data and shows an em dash for weeks without any", () => {
    const rs = [
      ride("a1", at("2026-12-14", 9), 10),
      ride("a2", at("2026-12-14", 10), 10),
      ride("a3", at("2026-12-14", 11), 10),
      ride("b1", at("2026-12-07", 9), 10),
      ride("b2", at("2026-12-07", 10), 10),
    ];
    const rr = [
      withPower("a1", { "200": 60 }),
      withPower("a2", { "200": 60 }),
      noPower("a3"),
      noPower("b1"),
      noPower("b2"),
    ];
    const t = view(build(rs, rr, 200));
    expect(t).toContain(
      "3 Rides have no power data and are left out of zone times.",
    );
    expect(t).toMatch(/2026-12-07 20 — — — — — — — — — — 2 0/);
    expect(t).toMatch(/2026-12-14 30 0:00 0:00 0:00 2:00/);
    expect(t).toMatch(/2026-11-30 0 0:00/);
    const one = view(build(rs.slice(0, 3), rr.slice(0, 3), 200));
    expect(one).toContain(
      "1 Ride has no power data and is left out of zone times.",
    );
    expect(view(build(rs.slice(0, 2), rr.slice(0, 2), 200))).not.toContain(
      "no power data and",
    );
    const pending = build(rs, rr.slice(0, 3), 200, { fillPending: true });
    expect(view(pending, true)).toContain(
      "1 Ride has no power data and is left out of zone times.",
    );
    expect(view(pending, true)).toContain(
      "Some figures are still being worked out.",
    );
  });

  it("1400-S4 says zone times need an FTP and still shows Load", () => {
    const week = {
      start: "2026-12-14",
      load: 40,
      noPower: 0,
      notAvailable: 0,
    };
    const t = view({ hasFtp: false, weeks: [week], total: week });
    expect(t).toContain("Zone times need an FTP. Set your FTP to see them.");
    expect(t).toContain("2026-12-14 40");
    expect(t).not.toContain("0:00");
  });
});
