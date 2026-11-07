import { describe, expect, it } from "vitest";
import { buildCalendar, type RideSummary } from "./index.js";

const ride = (id: string, startedAt: number, extra: Partial<RideSummary> = {}): RideSummary => ({
  id,
  name: id,
  startedAt,
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: 140,
  distanceMeters: 30000,
  powerGraph: [],
  ...extra,
});
// Local times, so the tests hold in any time zone.
const at = (y: number, m: number, d: number, h = 8) => new Date(y, m - 1, d, h).getTime();

describe("buildCalendar", () => {
  it("is empty without Rides", () => {
    expect(buildCalendar([])).toEqual([]);
  });

  it("groups Rides into Monday-start weeks, newest first, with every Ride on a shared day", () => {
    // 2026-11-02 is a Monday.
    const weeks = buildCalendar([
      ride("sun", at(2026, 11, 1)),
      ride("mon-am", at(2026, 11, 2, 7)),
      ride("mon-pm", at(2026, 11, 2, 18)),
      ride("sat", at(2026, 11, 7)),
    ]);
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-11-02", "2026-10-26"]);
    expect(weeks[0]!.days[0]!.date).toBe("2026-11-02");
    expect(weeks[0]!.days[0]!.rides.map((r) => r.id)).toEqual(["mon-am", "mon-pm"]);
    expect(weeks[0]!.days[5]!.rides.map((r) => r.id)).toEqual(["sat"]);
    expect(weeks[1]!.days[6]!.rides.map((r) => r.id)).toEqual(["sun"]);
  });

  it("totals time, distance and Load per week, ignoring missing distance and Load", () => {
    const [week] = buildCalendar([
      ride("a", at(2026, 11, 2), { durationSeconds: 1800, distanceMeters: 10000, load: 20.5 }),
      ride("b", at(2026, 11, 4), { durationSeconds: 600, distanceMeters: null, load: null }),
      ride("c", at(2026, 11, 4, 18), { durationSeconds: 60, distanceMeters: 500, load: 1 }),
    ]);
    expect(week).toMatchObject({ rideCount: 3, durationSeconds: 2460, distanceMeters: 10500, load: 21.5 });
  });

  it("keeps empty weeks between Rides, with zero totals", () => {
    const weeks = buildCalendar([ride("new", at(2026, 11, 3)), ride("old", at(2026, 10, 14))]);
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-11-02", "2026-10-26", "2026-10-19", "2026-10-12"]);
    expect(weeks[1]).toMatchObject({ rideCount: 0, durationSeconds: 0, distanceMeters: 0, load: 0 });
    expect(weeks[1]!.days).toHaveLength(7);
  });
});
