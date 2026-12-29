import { type Analysis, durabilityOf } from "@turbo/core";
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
      '<section class="ride-debrief" aria-labelledby="ride-debrief-title"><h3 id="ride-debrief-title">Debrief</h3><h4>The Ride</h4><p>Good.</p><h4>Take away</h4><p>Easy day.</p></section>',
    );
  });
});

describe("2152-S1 DebriefSection under four headings", () => {
  const head =
    '<section class="ride-debrief" aria-labelledby="ride-debrief-title"><h3 id="ride-debrief-title">Debrief</h3><h4>The Ride</h4><p>Good.</p>';
  const html = (debrief: object) =>
    mod
      ? renderToStaticMarkup(
          <mod.DebriefSection
            debrief={{ summary: "Good.", takeaway: "Easy day.", ...debrief }}
          />,
        )
      : "";
  it("2230-S3 the Debrief holds no Your bests part", () => {
    expect(
      html({ bests: "Best minute 145 W.", built: "Aerobic endurance." }),
    ).toBe(
      `${head}<h4>What it built</h4><p>Aerobic endurance.</p><h4>Take away</h4><p>Easy day.</p></section>`,
    );
  });
  it("2152-S1 a missing or blank part gets no heading", () => {
    const two = `${head}<h4>Take away</h4><p>Easy day.</p></section>`;
    expect(html({})).toBe(two);
    expect(html({ bests: " ", built: "" })).toBe(two);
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

const writer = await import("./debriefText.js").catch(() => undefined);
const write = (facts: object) =>
  typeof writer?.writeDebrief === "function"
    ? writer.writeDebrief(facts)
    : "no writeDebrief";
const ZN = [
  "Active recovery",
  "Endurance",
  "Tempo",
  "Threshold",
  "VO2max",
  "Anaerobic",
  "Neuromuscular",
];
const zones = (secs: number[]) =>
  secs.map((seconds, i) => ({
    zone: `Z${i + 1}`,
    name: ZN[i],
    seconds,
    percent: 1,
  }));
const HARD = "This was hard work. Take an easy day before your next hard Ride.";
const AEROBIC =
  "Aerobic endurance: riding for longer and recovering faster between efforts.";

describe("2175 writeDebrief", () => {
  it("2175-S1 a power Ride with bests and an endurance base", () => {
    expect(
      write({
        rideTimeSeconds: 3720,
        averagePowerWatts: 182,
        load: 64,
        powerZones: zones([600, 2400, 500, 120, 60, 30, 10]),
        bests: [
          {
            duration: "5 seconds",
            watts: 612,
            newBest: false,
            cadenceRpm: 104,
          },
          { duration: "1 minute", watts: 320, newBest: true },
          { duration: "5 minutes", watts: 245, newBest: false, cadenceRpm: 92 },
          {
            duration: "20 minutes",
            watts: 228,
            newBest: false,
            cadenceRpm: 90,
          },
        ],
        rideType: "endurance",
        built: ["recovery", "aerobic endurance"],
        lastFourWeeks: { rides: 6, hours: 7.5, enduranceHours: 5.25 },
        fourWeeksBefore: { rides: 5, hours: 6, enduranceHours: 4 },
        enduranceBase: "growing",
      }),
    ).toEqual({
      summary:
        "Endurance ride. 1 hour 2 minutes, 182 W average, load 64. Most time in Endurance (40 minutes), then Active recovery (10 minutes).",
      bests:
        "5 seconds: 612 W at 104 rpm\n1 minute: 320 W, a new best\n5 minutes: 245 W at 92 rpm\n20 minutes: 228 W at 90 rpm",
      built: `${AEROBIC}\nYour endurance base is growing: 5 hours 15 minutes of endurance riding in the four weeks before this Ride, against 4 hours in the four before that.`,
      takeaway: "Steady riding like this builds your base. Do it often.",
    });
  });
  it("2175-S2 heart rate only, neither, and nothing", () => {
    expect(
      write({
        rideTimeSeconds: 2700,
        averageHeartRateBpm: 138,
        heartRateZones: zones([300, 1500, 900, 0, 0]),
        rideType: "tempo",
        built: ["aerobic endurance", "muscular endurance"],
      }),
    ).toEqual({
      summary:
        "Tempo ride. 45 minutes. Most time in Endurance (25 minutes), then Tempo (15 minutes).",
      built: `${AEROBIC}\nMuscular endurance: holding a strong, steady pace for longer.`,
      takeaway:
        "Steady, fairly hard work. An easy day after it helps you gain from it.",
    });
    expect(write({ rideTimeSeconds: 1800 })).toEqual({
      summary: "30 minutes.",
      takeaway: "",
    });
    expect(write({})).toBeNull();
  });
  it("2175-S3 a planned indoor Workout with hard efforts", () => {
    expect(
      write({
        rideTimeSeconds: 3600,
        averagePowerWatts: 210,
        load: 88,
        plannedLoad: 85,
        powerZones: zones([900, 1200, 300, 300, 600, 240, 60]),
        bests: [
          { duration: "5 minutes", watts: 290, newBest: true, cadenceRpm: 95 },
        ],
        rideType: "easy riding with repeated hard efforts",
        built: ["recovery", "aerobic endurance", "VO2max"],
      }),
    ).toEqual({
      summary:
        "Easy riding with repeated hard efforts. 1 hour, 210 W average, load 88 of 85 planned. Most time in Endurance (20 minutes), then Active recovery (15 minutes). 15 minutes was above threshold.",
      bests: "5 minutes: 290 W at 95 rpm, a new best",
      built: `${AEROBIC}\nVO2max: using more oxygen in hard efforts of a few minutes.`,
      takeaway: HARD,
    });
  });
  it("2175-S4 every type, area and time", () => {
    const types: [string, string, string][] = [
      [
        "easy riding with repeated hard efforts",
        "Easy riding with repeated hard efforts.",
        HARD,
      ],
      ["hard efforts", "Hard efforts.", HARD],
      ["threshold", "Threshold ride.", HARD],
      [
        "tempo",
        "Tempo ride.",
        "Steady, fairly hard work. An easy day after it helps you gain from it.",
      ],
      [
        "endurance",
        "Endurance ride.",
        "Steady riding like this builds your base. Do it often.",
      ],
      [
        "recovery",
        "Recovery ride.",
        "An easy day well spent. You should be fresher for your next hard Ride.",
      ],
      [
        "mixed",
        "Mixed ride.",
        "A bit of everything. To build one thing most, keep a Ride to one kind of effort.",
      ],
    ];
    for (const [t, summary, takeaway] of types)
      expect(write({ rideType: t })).toEqual({ summary, takeaway });
    expect(write({ rideType: "recovery", built: ["recovery"] })).toMatchObject({
      built:
        "Recovery: easy riding that helps you be fresh for the next hard Ride.",
    });
    expect(
      write({
        built: ["threshold power", "anaerobic capacity", "sprint power"],
      }),
    ).toMatchObject({
      built:
        "Threshold power: raising the hard pace you can hold for about an hour.\nAnaerobic capacity: repeating very hard efforts of up to two minutes.\nSprint power: more power for a few seconds.",
    });
    const times: [number, string][] = [
      [1, "1 second."],
      [45, "45 seconds."],
      [61, "1 minute."],
      [3660, "1 hour 1 minute."],
      [7200, "2 hours."],
      [9120, "2 hours 32 minutes."],
    ];
    for (const [s, summary] of times)
      expect(write({ rideTimeSeconds: s })).toMatchObject({ summary });
  });
});

const rideAnalysis = (): Analysis => {
  const n = 2400;
  return {
    ...bare,
    ftp: 200,
    startedAt: Date.parse("2026-12-20T08:00:00Z"),
    chart: {
      time: Array.from({ length: n }, (_, i) => i),
      power: Array.from({ length: n }, () => 140),
      heartRate: Array.from({ length: n }, (_, i) => 130 + Math.floor(i / 120)),
      target: Array.from({ length: n }, () => null),
      cadence: Array.from({ length: n }, () => 90),
    },
  };
};

describe("2175 the panel", () => {
  it("2175-S5 the panel writes the debrief with the setting off or missing", async () => {
    const panel = mod?.RideDebriefPanel;
    expect(typeof panel).toBe("function");
    if (typeof panel !== "function") return;
    const { QueryClient, QueryClientProvider } = await import(
      "@tanstack/react-query"
    );
    const { SETTINGS_KEY } = await import("./accountSettings.js");
    const Panel = panel;
    const html = (data: Record<string, unknown> | undefined, a: Analysis) => {
      const client = new QueryClient();
      if (data) client.setQueryData(SETTINGS_KEY, data);
      return renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <Panel rideId="r1" analysis={a} />
        </QueryClientProvider>,
      );
    };
    for (const data of [{ rideDebrief: false }, undefined]) {
      const out = html(data, rideAnalysis());
      expect(out).toContain("<h4>The Ride</h4><p>Endurance ride.</p>");
      expect(out).not.toContain("<h4>Your bests</h4>");
      expect(out).toContain(`<h4>What it built</h4><p>${AEROBIC}</p>`);
      expect(out).toContain(
        "<h4>Take away</h4><p>Steady riding like this builds your base. Do it often.</p>",
      );
      for (const no of [
        "Turn on AI debrief",
        "Writing your debrief…",
        "could not be written",
      ])
        expect(out).not.toContain(no);
    }
    expect(html({ rideDebrief: false }, bare)).not.toContain("ride-debrief");
  });
});

describe("2177-S2 the debrief module holds no AI call", () => {
  it("2177-S2 exports only the section and the panel and names no route", async () => {
    const { readFileSync } = await import("node:fs");
    const m: Record<string, unknown> = { ...mod };
    for (const n of [
      "askDebrief",
      "loadRideDebrief",
      "shouldAskDebrief",
      "DebriefStatus",
      "DebriefOff",
    ])
      expect(m[n]).toBeUndefined();
    expect(typeof m.DebriefSection).toBe("function");
    expect(typeof m.RideDebriefPanel).toBe("function");
    expect(
      readFileSync(new URL("./RideDebrief.tsx", import.meta.url), "utf8"),
    ).not.toContain("/api/coach-debrief");
  });
});

describe("2232-S2 DebriefSection parts", () => {
  const full = {
    summary:
      "Easy riding with repeated hard efforts. 1 minute, 150 W average, load 1.",
    bests: "5 seconds: 400 W",
    built: "Sprint power: more power for a few seconds.",
    takeaway:
      "This was hard work. Take an easy day before your next hard Ride.",
  };
  const bare2 = { summary: "1 minute.", built: " ", takeaway: "" };
  const html = (debrief: object, part: "summary" | "built") =>
    mod
      ? renderToStaticMarkup(
          <mod.DebriefSection
            debrief={{ summary: "", takeaway: "", ...debrief }}
            part={part}
          />,
        )
      : "";
  it("2232-S2 the summary part and the built part", () => {
    expect(html(full, "summary")).toBe(
      '<p class="ride-page-summary">Easy riding with repeated hard efforts. This was hard work. Take an easy day before your next hard Ride.</p>',
    );
    expect(html(full, "built")).toBe(
      '<section class="ride-debrief" aria-labelledby="ride-built-title"><h3 id="ride-built-title">What it built</h3><p>Sprint power: more power for a few seconds.</p></section>',
    );
    expect(html(bare2, "summary")).toBe("");
    expect(html(bare2, "built")).toBe("");
  });
});
