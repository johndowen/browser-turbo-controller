import { describe, expect, it } from "vitest";

interface Ride {
  date: string;
  name: string;
  text: string;
  load: number;
}
const mod: { peakRides?: (i: Input) => Ride[] } = await import(
  "./peakRides.js"
).catch(() => ({}));

interface Input {
  from: { date: string; fitness: number };
  planned: { date: string; name: string; text: string; load: number }[];
  peak: { date: string; target: number };
  ftp: number;
}
const from = { date: "2026-12-08", fitness: 56.2 };
const own = [{ date: "2026-12-16", name: "x", text: "", load: 80 }];
const run = (target: number): Ride[] =>
  mod.peakRides?.({
    from,
    planned: own,
    peak: { date: "2027-01-03", target },
    ftp: 250,
  }) ?? [];

const days = (a: string, b: string): string[] => {
  const out: string[] = [];
  const d = new Date(`${a}T00:00:00Z`);
  while (d.toISOString().slice(0, 10) <= b) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
};

const replay = (rides: Ride[]) => {
  const loads = new Map<string, number>([["2026-12-16", 80]]);
  for (const r of rides) loads.set(r.date, r.load);
  const e = Math.exp(-1 / 42);
  let f = from.fitness;
  const series = [f];
  for (const day of days("2026-12-09", "2027-01-03")) {
    f = f * e + (loads.get(day) ?? 0) * (1 - e);
    series.push(f);
  }
  return series;
};
const maxWeekRise = (s: number[]) => {
  let m = -Infinity;
  for (let i = 0; i + 7 < s.length; i++)
    m = Math.max(m, (s[i + 7] ?? 0) - (s[i] ?? 0));
  return m;
};

describe("1830-S1 rides reach the peak target on days with no Planned Workout", () => {
  it("1830-S1 one ride a free day, 81 min first, ending between 60 and 61", () => {
    const rides = run(60);
    const want = days("2026-12-09", "2027-01-03").filter(
      (d) => d !== "2026-12-16",
    );
    expect(rides.map((r) => r.date)).toEqual(want);
    expect(rides[0]).toEqual({
      date: "2026-12-09",
      name: "Endurance 81 min",
      text: "-81m 70%",
      load: 66.15,
    });
    const s = replay(rides);
    expect(s.at(-1)).toBeGreaterThan(60);
    expect(s.at(-1)).toBeLessThanOrEqual(61);
    expect(maxWeekRise(s)).toBeLessThanOrEqual(5);
  });
});

describe("1830-S2 a target above the safe rise stops at the safe Fitness", () => {
  it("1830-S2 first ride 108 min, ending above 70.5 and at most 71.2", () => {
    const rides = run(80);
    expect(rides[0]?.name).toBe("Endurance 108 min");
    const s = replay(rides);
    expect(s.at(-1)).toBeGreaterThan(70.5);
    expect(s.at(-1)).toBeLessThanOrEqual(71.2);
    expect(maxWeekRise(s)).toBeLessThanOrEqual(5);
  });
});
