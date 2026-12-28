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
  it("2152-S1 all four parts", () => {
    expect(
      html({ bests: "Best minute 145 W.", built: "Aerobic endurance." }),
    ).toBe(
      `${head}<h4>Your bests</h4><p>Best minute 145 W.</p><h4>What it built</h4><p>Aerobic endurance.</p><h4>Take away</h4><p>Easy day.</p></section>`,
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

describe("2147 loadRideDebrief", () => {
  const DAY = 86_400_000;
  const T = Date.parse("2026-12-20T08:00:00Z");
  const analysis = (): Analysis => {
    const n = 2400;
    return {
      ...bare,
      ftp: 200,
      startedAt: T,
      chart: {
        time: Array.from({ length: n }, (_, i) => i),
        power: Array.from({ length: n }, () => 140),
        heartRate: Array.from(
          { length: n },
          (_, i) => 130 + Math.floor(i / 120),
        ),
        target: Array.from({ length: n }, () => null),
        cadence: Array.from({ length: n }, () => 90),
      },
    };
  };
  const run = async (opts: { fail: boolean; noToken?: boolean }) => {
    const { QueryClient } = await import("@tanstack/react-query");
    const posted: unknown[] = [];
    const ids = ["a", "b", "c", "d"];
    const ok = (body: unknown) => Response.json(body);
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/coach-debrief")) {
        posted.push(JSON.parse(String(init?.body)));
        return ok({
          debrief: { summary: "Steady.", takeaway: "Rest tomorrow." },
        });
      }
      if (url === "/api/records-rides?rideBests=1")
        return ok({
          rides: [
            {
              id: "old",
              startedAt: T - DAY,
              bests: [100, 90, 80, 70],
              outdoor: false,
            },
          ],
        });
      if (opts.fail) return new Response("no", { status: 500 });
      if (url === "/api/records-rides?bands=1") {
        const bands = [
          { a: { "140": 1800, "200": 1800 } },
          { b: { "120": 1800 } },
          { c: { "140": 3600 } },
          { d: {} },
        ];
        return ok({
          rides: ids.map((id, i) => ({
            id,
            hasPower: true,
            powerBands: Object.values(bands[i] ?? {})[0],
          })),
        });
      }
      if (url.startsWith("/api/calendar?")) {
        const at = [1, 10, 30, 60];
        const dur = [3600, 1800, 7200, 3600];
        return ok({
          rides: ids.map((id, i) => ({
            id,
            startedAt: T - (at[i] ?? 0) * DAY,
            durationSeconds: dur[i],
          })),
        });
      }
      return new Response("no", { status: 404 });
    };
    const result = mod?.loadRideDebrief
      ? await mod.loadRideDebrief({
          client: new QueryClient(),
          token: async () => (opts.noToken ? null : "tok"),
          fetcher,
          rideId: "r",
          analysis: analysis(),
          thresholdHeartRate: 170,
        })
      : "missing";
    return { result, posted };
  };
  const factsOf = (p: unknown[]): Record<string, unknown> => {
    const body: unknown = p[0];
    if (typeof body !== "object" || body === null || !("facts" in body))
      return {};
    const f = body.facts;
    return typeof f === "object" && f !== null
      ? Object.fromEntries(Object.entries(f))
      : {};
  };
  it("2147-S1 the posted facts hold cadence, new bests, drift and four weeks", async () => {
    const r = await run({ fail: false });
    expect(r.result).toEqual({
      summary: "Steady.",
      takeaway: "Rest tomorrow.",
    });
    const f = factsOf(r.posted);
    expect(f.averageCadenceRpm).toBe(90);
    expect(JSON.stringify(f.bests)).toContain('"newBest":true');
    expect(JSON.stringify(f.bests)).toContain('"cadenceRpm":90');
    expect(typeof f.heartRateDriftPercent).toBe("number");
    expect(f.lastFourWeeks).toEqual({
      rides: 2,
      hours: 1.5,
      enduranceHours: 1,
    });
  });
  it("2147-S2 failed bands and calendar still post without four weeks; no token posts nothing", async () => {
    const r = await run({ fail: true });
    const f = factsOf(r.posted);
    expect(r.posted.length).toBe(1);
    expect(f.averageCadenceRpm).toBe(90);
    for (const k of ["lastFourWeeks", "fourWeeksBefore", "enduranceBase"])
      expect(Object.keys(f)).not.toContain(k);
    const n = await run({ fail: false, noToken: true });
    expect(n.result).toBeNull();
    expect(n.posted).toEqual([]);
  });
});

const sectionOpen =
  '<section class="ride-debrief" aria-labelledby="ride-debrief-title"><h3 id="ride-debrief-title">Debrief</h3>';

describe("2154 DebriefStatus and the panel", () => {
  it("2154-S1 writing and offline lines are status paragraphs", () => {
    const Status = mod?.DebriefStatus;
    expect(typeof Status).toBe("function");
    if (typeof Status !== "function") return;
    expect(renderToStaticMarkup(<Status state="writing" />)).toBe(
      `${sectionOpen}<p role="status">Writing your debrief…</p></section>`,
    );
    expect(renderToStaticMarkup(<Status state="offline" />)).toBe(
      `${sectionOpen}<p role="status">Your debrief will be written when you are back online.</p></section>`,
    );
  });
  it("2154-S2 failed shows an alert and one Try again button", () => {
    const Status = mod?.DebriefStatus;
    expect(typeof Status).toBe("function");
    if (typeof Status !== "function") return;
    let calls = 0;
    const onRetry = () => {
      calls += 1;
    };
    const element = <Status state="failed" onRetry={onRetry} />;
    const html = renderToStaticMarkup(element);
    expect(html.startsWith(sectionOpen)).toBe(true);
    expect(html).toContain(
      '<p role="alert">Your debrief could not be written.</p>',
    );
    expect(html.match(/<button/g)?.length).toBe(1);
    expect(html).toContain(">Try again</button>");
    const tree = Status({ state: "failed", onRetry });
    const children = tree.props.children;
    const button = children[1].props.children[1];
    button.props.onClick();
    expect(calls).toBe(1);
  });
});

describe("2156 DebriefOff and the panel with the debrief off", () => {
  it("2156-S1 DebriefOff offers one Turn on AI debrief button", () => {
    const Off = mod?.DebriefOff;
    expect(typeof Off).toBe("function");
    if (typeof Off !== "function") return;
    let turned = 0;
    const el = Off({ onTurnOn: () => (turned += 1) });
    const html = renderToStaticMarkup(el);
    expect(html).toContain(
      '<section class="ride-debrief" aria-labelledby="ride-debrief-title"><h3 id="ride-debrief-title">Debrief</h3><p class="muted">Ride numbers only: no location, name or email.</p>',
    );
    expect(html.match(/<button/g)?.length).toBe(1);
    expect(html).toContain("Turn on AI debrief</button>");
    const find = (n: unknown): (() => void) | undefined => {
      if (typeof n !== "object" || n === null || !("props" in n)) return;
      const props = n.props;
      if (typeof props !== "object" || props === null) return;
      if ("onClick" in props && typeof props.onClick === "function") {
        const click = props.onClick;
        return () => click();
      }
      if (!("children" in props)) return;
      for (const k of [props.children].flat()) {
        const f = find(k);
        if (f) return f;
      }
    };
    find(el)?.();
    expect(turned).toBe(1);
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
      expect(out).toContain("<h4>Your bests</h4>");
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
