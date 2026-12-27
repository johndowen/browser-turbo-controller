import { type Analysis, durabilityOf, rideFacts } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

const mod = await import("./RideDebrief.js").catch(() => undefined);
const facter = await import("./debriefFacts.js").catch(() => undefined);

const bare: unknown = {
  laps: [],
  ridden: null,
  planned: null,
  chart: { time: [], power: [], heartRate: [], target: [] },
};
const isAnalysis = (v: unknown): v is Analysis =>
  typeof v === "object" && v !== null && "laps" in v;
if (!isAnalysis(bare)) throw new Error("fixture");
const facts = rideFacts({
  analysis: bare,
  durability: null,
  newBests: [],
  day: null,
  weakness: null,
});

const run = async (answer: () => Promise<Response>) => {
  const calls: unknown[][] = [];
  const fetcher: typeof fetch = async (...args) => {
    calls.push(args);
    return answer();
  };
  const result = mod
    ? await mod.askDebrief(fetcher, "t", "r1", facts)
    : "missing";
  return { result, calls };
};

describe("1865-S1 askDebrief", () => {
  it("1865-S1 a 200 gives the debrief from one POST", async () => {
    const r = await run(async () =>
      Response.json({ debrief: { summary: "Good.", takeaway: "Easy day." } }),
    );
    expect(r.result).toEqual({ summary: "Good.", takeaway: "Easy day." });
    expect(r.calls).toEqual([
      [
        "/api/coach-debrief",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer t",
            "content-type": "application/json",
          },
          body: JSON.stringify({ rideId: "r1", facts }),
        },
      ],
    ]);
  });
  it("1865-S1 a throwing fetch is sent once", async () => {
    const r = await run(async () => {
      throw new TypeError("offline");
    });
    expect(r.result).toBeNull();
    expect(r.calls).toHaveLength(1);
  });
  it("1865-S1 a 403 is sent once", async () => {
    const r = await run(async () => new Response("{}", { status: 403 }));
    expect(r.result).toBeNull();
    expect(r.calls).toHaveLength(1);
  });
});

describe("1865-S2 shouldAskDebrief", () => {
  it("2119-S2 every Ride with the switch on asks", () => {
    const ask = (rideId: string, switchOn: unknown) =>
      mod ? mod.shouldAskDebrief({ rideId, switchOn }) : "missing";
    expect(ask("r1", true)).toBe(true);
    expect(ask("r1", false)).toBe(false);
    expect(ask("r1", undefined)).toBe(false);
    expect(ask("outdoor:x", true)).toBe(true);
    expect(ask("outdoor:x", false)).toBe(false);
  });
});

describe("1865-S3 DebriefSection", () => {
  it("1865-S3 renders the summary and take-away", () => {
    const html = mod
      ? renderToStaticMarkup(
          <mod.DebriefSection
            debrief={{ summary: "Good.", takeaway: "Easy day." }}
          />,
        )
      : "";
    expect(html).toBe(
      '<section class="ride-debrief" aria-labelledby="ride-debrief-title"><h3 id="ride-debrief-title">Debrief</h3><p>Good.</p><p><strong>Take away:</strong> Easy day.</p></section>',
    );
  });
});

describe("2141-S4 the page's facts", () => {
  const withPower = (
    power: (number | null)[],
    hr: (number | null)[],
  ): Analysis => ({
    ...bare,
    ftp: 200,
    startedAt: 1_700_000_000_000,
    chart: {
      time: power.map((_, i) => i),
      power,
      heartRate: hr,
      target: power.map(() => null),
    },
  });
  it("2144-S5 the facts hold the four-week comparison only with rides and bands", () => {
    const DAY = 86_400_000;
    const T = Date.parse("2026-12-20T08:00:00Z");
    const a = { ...withPower([120, 120], [150, 150]), ftp: 200, startedAt: T };
    const fitnessRides = [
      { id: "a", startedAt: T - 1 * DAY, durationSeconds: 3600 },
      { id: "b", startedAt: T - 10 * DAY, durationSeconds: 1800 },
      { id: "c", startedAt: T - 30 * DAY, durationSeconds: 7200 },
      { id: "d", startedAt: T - 60 * DAY, durationSeconds: 3600 },
      { id: "r", startedAt: T, durationSeconds: 5400 },
    ];
    const band = (id: string, powerBands: Record<string, number>) => ({
      id,
      hasPower: true,
      powerBands,
    });
    const bands = [
      band("a", { "140": 1800, "200": 1800 }),
      band("b", { "120": 1800 }),
      band("c", { "140": 3600 }),
      band("d", {}),
      band("r", { "140": 5400 }),
    ];
    const input = {
      analysis: a,
      rideId: "r",
      thresholdHeartRate: 170,
      accountRides: null,
    };
    const got = facter?.debriefFacts?.({ ...input, fitnessRides, bands });
    expect(got?.lastFourWeeks).toEqual({
      rides: 2,
      hours: 1.5,
      enduranceHours: 1,
    });
    expect(got?.fourWeeksBefore).toEqual({
      rides: 1,
      hours: 2,
      enduranceHours: 1,
    });
    expect(got?.enduranceBase).toBe("steady");
    for (const o of [
      { fitnessRides: null, bands },
      { fitnessRides, bands: null },
    ]) {
      const k = Object.keys(facter?.debriefFacts?.({ ...input, ...o }) ?? {});
      expect(k).not.toContain("lastFourWeeks");
      expect(k).not.toContain("enduranceBase");
    }
  });
  it("2141-S4 new bests follow the account list and drift is worked out", () => {
    const power = [...Array(30).fill(170), ...Array(70).fill(120)];
    const a = withPower(
      power,
      power.map(() => 150),
    );
    const known = facter?.debriefFacts?.({
      analysis: a,
      rideId: "r1",
      thresholdHeartRate: 170,
      accountRides: [],
    });
    expect(known?.bests?.map((b) => b.newBest)).toEqual([true, true]);
    const unknown = facter?.debriefFacts?.({
      analysis: a,
      rideId: "r1",
      thresholdHeartRate: 170,
      accountRides: null,
    });
    expect(unknown?.bests?.map((b) => b.newBest)).toEqual([false, false]);
    const long = withPower(
      Array(2400).fill(140),
      Array.from({ length: 2400 }, (_, i) => 130 + Math.floor(i / 120)),
    );
    const drift = facter?.debriefFacts?.({
      analysis: long,
      rideId: "r1",
      thresholdHeartRate: 170,
      accountRides: [],
    });
    const expected = durabilityOf(
      long.chart.time.map((t, i) => ({
        ts: t * 1000,
        power: long.chart.power[i] ?? null,
        heartRate: long.chart.heartRate[i] ?? null,
      })),
      200,
    ).decoupling;
    expect(expected).toBe(5.1);
    expect(drift?.heartRateDriftPercent).toBe(expected);
  });
});
