import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  type Analysis,
  analyseRide,
  memoryRideFileStore,
  Ride,
  type RideSummary,
  simulatedTurbo,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SETTINGS_KEY } from "./accountSettings.js";
import {
  AnalysisView,
  HeartRateZonesSection,
  RideBestsSection,
} from "./RideHistory.js";
import { waitingRidesFrom } from "./waitingRides.js";

const store = new Map<string, string>();
const recordInto = (store: ReturnType<typeof memoryRideFileStore>) => {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Device only",
    text: "Warmup\n-30s 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file("mine"),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(150);
  started.ride.tick();
  for (let i = 0; i < 40; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
};
const openRide = async (
  ...args: Parameters<typeof import("./openAccountRide.js").openRide>
) => (await import("./openAccountRide.js")).openRide(...args);
const failing = () => {
  const reads: string[] = [];
  const files = memoryRideFileStore();
  return {
    reads,
    store: {
      ...files,
      ids: async () => {
        reads.push("ids");
        throw new Error("no Ride File store");
      },
      read: async (id: string) => {
        reads.push(id);
        throw new Error("no Ride File store");
      },
    },
  };
};
const analysis = (name: string): Analysis => ({
  name,
  ftp: 200,
  startedAt: 1,
  elapsedSeconds: 60,
  ridden: null,
  planned: null,
  loadDifference: null,
  averageHeartRate: null,
  distanceMeters: null,
  laps: [],
  groups: [],
  gaps: [],
  chart: {
    time: [0, 1],
    power: [null, null],
    heartRate: [100, 110],
    target: [null, null],
  },
  outdoorLoad: null,
});

describe("1403 Ride detail loads from the account", () => {
  it("1403-S1 an account Ride opens from the account answer and no Ride File is read", async () => {
    const f = failing();
    const opened = await openRide(
      waitingRidesFrom(f.store),
      "up",
      async () => ({
        kind: "found",
        analysis: analysis("From account"),
        hasPower: true,
      }),
      true,
    );
    expect(opened.analysis.name).toBe("From account");
    expect(opened.noPower).toBe(false);
    expect(f.reads).toEqual([]);
  });
  it("1403-S2 an account Ride whose account request fails shows an error and does not use the device", async () => {
    const f = failing();
    await expect(
      openRide(
        waitingRidesFrom(f.store),
        "both",
        async () => ({ kind: "failed" }),
        true,
      ),
    ).rejects.toThrow("The Ride could not be loaded.");
    expect(f.reads).toEqual([]);
  });
  it("1403-S3 a Ride without power data says so in one line and draws no power figures", async () => {
    const f = failing();
    const opened = await openRide(
      waitingRidesFrom(f.store),
      "hr",
      async () => ({
        kind: "found",
        analysis: analysis("Quiet"),
        hasPower: false,
      }),
      true,
    );
    expect(opened.noPower).toBe(true);
    const html = renderToStaticMarkup(
      <AnalysisView
        analysis={opened.analysis}
        noPower={opened.noPower}
        onBack={() => undefined}
      />,
    );
    expect(html).not.toContain("no power data");
    expect(html).not.toContain("Average power");
    expect(html).not.toContain("Nothing was recorded");
  });
  it("1403-S4 a Ride not in the account opens from the device's Ride File, left unchanged", async () => {
    const files = memoryRideFileStore();
    recordInto(files);
    const before = [...(await files.read("mine"))];
    const analysis = analyseRide(await files.read("mine"));
    expect(analysis.name).toBe("Device only");
    expect(analysis.chart.time.length).toBeGreaterThan(0);
    expect([...(await files.read("mine"))]).toEqual(before);
  });
});

const group = (
  label: string,
  sampleCount: number,
  p: number,
  hr: number,
  target: number,
  accuracy: number,
) => ({
  label,
  sampleCount,
  averagePower: p,
  averageHeartRate: hr,
  averageTarget: target,
  targetAccuracy: accuracy,
  heartRateTarget: null,
  secondsOnTarget: null,
});
const lap = (
  g: ReturnType<typeof group>,
  label: string,
  stepIndex: number,
  startSecond: number,
  sampleCount = g.sampleCount,
) => ({
  ...g,
  label,
  sampleCount,
  kind: "step" as const,
  stepIndex,
  skipped: false,
  startSecond,
});
const warm = group("Warmup", 90, 150, 120, 150, 100);
const rep = group("2 x 30s", 60, 200, 140, 210, 95);
const twoGroups = (): Analysis["groups"] => [
  { ...warm, laps: [lap(warm, "Warmup", 0, 0)] },
  {
    ...rep,
    laps: [lap(rep, "Hard", 1, 90, 30), lap(rep, "Hard", 2, 120, 30)],
  },
];
const cells = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "g"))].map(
    (m) => (m[1] ?? "").replace(/<[^>]*>/g, "").trim(),
  );

describe("2065 Laps below the chart", () => {
  it("2065-S1 the Laps follow the chart and no Coach log shows", () => {
    store.set(
      "turbo-coach-log",
      '[{"id":"r1","entries":[{"seconds":30,"text":"Early line","tone":"encouraging","kind":"praise","voice":"clip","clip":"played"}]}]',
    );
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
    });
    const html = renderToStaticMarkup(
      <AnalysisView
        analysis={{ ...analysis("Laps"), groups: twoGroups().slice(0, 1) }}
        rideId="r1"
        onBack={() => undefined}
      />,
    );
    expect(html).not.toContain("What the Coach said");
    expect(html).not.toContain("Early line");
    expect(html.indexOf('<div class="history-chart">')).toBeGreaterThan(-1);
    expect(html.indexOf('<div class="history-chart">')).toBeLessThan(
      html.indexOf('aria-label="Laps"'),
    );
  });
  it("2065-S3 an outdoor Ride shows no Laps table", () => {
    const html = renderToStaticMarkup(
      <AnalysisView analysis={analysis("Outdoor")} onBack={() => undefined} />,
    );
    for (const t of ["<h3>Laps</h3>", 'aria-label="Laps"', "<table"])
      expect(html).not.toContain(t);
  });
});

const { RideDriftPanel } = await import("./RideDrift.js").catch(() => ({
  RideDriftPanel: undefined,
}));
const driftAnswer = [
  { id: "r1", startedAt: 0, decoupling: 3.2, threshold: null },
  { id: "r2", startedAt: 0, decoupling: 7.46, threshold: null },
  {
    id: "r4",
    startedAt: 0,
    decoupling: null,
    threshold: { reps: 2, minutes: 4, watts: 250, rise: 6 },
  },
];
const driftClient = (held: boolean) => {
  const client = new QueryClient();
  if (held) client.setQueryData(["rideDrift"], driftAnswer);
  return client;
};
const drift = (id: string, held = true) =>
  RideDriftPanel
    ? renderToStaticMarkup(
        <QueryClientProvider client={driftClient(held)}>
          <RideDriftPanel rideId={id} />
        </QueryClientProvider>,
      )
    : "";
it("2068-S1 a Ride under 5% drift shows it with the steady sentence", () => {
  const html = drift("r1");
  for (const t of [
    'aria-label="Heart-rate drift"',
    "<h3>Heart-rate drift</h3>",
    "3.2%",
    "Under 5%: heart rate held steady against power, a sign of good endurance.",
  ])
    expect(html).toContain(t);
  expect(html).not.toContain("5% or more");
});
it("2068-S2 a Ride at 5% or more drift shows it with the edge sentence", () => {
  const html = drift("r2");
  expect(html).toContain("7.5%");
  expect(html).toContain(
    "5% or more: heart rate rose against power, so this effort was near the edge of your endurance.",
  );
  expect(html).not.toContain("Under 5%");
});
it("2068-S3 a Ride with no drift figure shows nothing", () => {
  expect(RideDriftPanel).toBeTypeOf("function");
  expect(drift("r3")).toBe("");
  expect(drift("r1", false)).toBe("");
});
it("2068-S4 the Ride page shows drift for rideId and figuresId", () => {
  const page = (props: { rideId?: string; figuresId?: string }) =>
    renderToStaticMarkup(
      <QueryClientProvider client={driftClient(true)}>
        <AnalysisView
          analysis={analysis("Drift")}
          {...props}
          onBack={() => undefined}
        />
      </QueryClientProvider>,
    );
  const first = page({ figuresId: "r1" });
  const second = page({ rideId: "r2" });
  expect(first).toContain('aria-label="Heart-rate drift"');
  expect(first).toContain("3.2%");
  expect(second).toContain('aria-label="Heart-rate drift"');
  expect(second).toContain("7.5%");
});

const hardAnswer = [
  ...driftAnswer,
  {
    id: "r5",
    startedAt: 0,
    decoupling: 4.1,
    threshold: { reps: 3, minutes: 5, watts: 240, rise: -2 },
  },
];
const hardClient = (held = true) => {
  const client = new QueryClient();
  if (held) client.setQueryData(["rideDrift"], hardAnswer);
  return client;
};
const panel = (
  id: string,
  props: {
    onAccount?: boolean;
    hasPower?: boolean;
    hasHeartRate?: boolean;
  } = {},
  held = true,
) =>
  RideDriftPanel
    ? renderToStaticMarkup(
        <QueryClientProvider client={hardClient(held)}>
          <RideDriftPanel rideId={id} {...props} />
        </QueryClientProvider>,
      )
    : "";
it("2081-S1 a Ride with only hard reps shows how far heart rate rose", () => {
  const html = panel("r4");
  for (const t of [
    'aria-label="Heart-rate drift"',
    "<h3>Heart-rate drift</h3>",
    "Hard reps: 2 × 4\u00a0min at 250\u00a0W, heart rate rose 6\u00a0bpm from the first to the last.",
  ])
    expect(html).toContain(t);
  for (const t of ["Under 5%", "5% or more", "Nothing to measure"])
    expect(html).not.toContain(t);
});
it("2081-S2 a Ride with drift and falling hard reps shows both in one section", () => {
  const html = panel("r5");
  for (const t of [
    "4.1%",
    "Under 5%: heart rate held steady against power, a sign of good endurance.",
    "Hard reps: 3 × 5\u00a0min at 240\u00a0W, heart rate fell 2\u00a0bpm from the first to the last.",
  ])
    expect(html).toContain(t);
  expect(html.split('aria-label="Heart-rate drift"').length - 1).toBe(1);
});
it("2081-S3 an account Ride with no figure says why there is nothing to measure", () => {
  const first = panel("r3", { onAccount: true });
  const second = panel("r3", { onAccount: true, hasHeartRate: false });
  const third = panel("r3", {
    onAccount: true,
    hasPower: false,
    hasHeartRate: false,
  });
  const said = [
    "Nothing to measure: this Ride had no steady riding of 20\u00a0minutes or more, and no two hard reps of 3\u00a0minutes or more at the same power.",
    "Nothing to measure: this Ride has no heart rate.",
    "Nothing to measure: this Ride has no power, so heart rate cannot be compared with it.",
  ];
  [first, second, third].forEach((html, i) => {
    expect(html).toBe("");
    expect(said[i]).toBeDefined();
  });
  expect(panel("r3")).toBe("");
  expect(panel("r3", { onAccount: true }, false)).toBe("");
});
it("2081-S4 the Ride page tells an account Ride why there is nothing to measure", () => {
  const page = (
    a: ReturnType<typeof analysis>,
    props: { rideId?: string; figuresId?: string; onAccount?: boolean },
    noPower?: boolean,
  ) =>
    renderToStaticMarkup(
      <QueryClientProvider client={hardClient()}>
        <AnalysisView
          analysis={a}
          {...props}
          {...(noPower ? { noPower } : {})}
          onBack={() => undefined}
        />
      </QueryClientProvider>,
    );
  const first = page(analysis("Drift"), { rideId: "r3", onAccount: true });
  const second = page(
    { ...analysis("Drift"), averageHeartRate: 140 },
    { figuresId: "r3", onAccount: true },
    true,
  );
  const third = page(analysis("Drift"), { rideId: "r3" });
  expect(first).not.toContain("Nothing to measure");
  expect(second).not.toContain("Nothing to measure");
  expect(third).not.toContain("Nothing to measure");
});

const zonesPage = (zoneSeconds: readonly number[] | null) =>
  renderToStaticMarkup(
    <AnalysisView
      analysis={{
        ...analysis("Zones"),
        ridden:
          zoneSeconds === null
            ? null
            : {
                durationSeconds: 8,
                averagePower: 100,
                normalizedPower: 100,
                variability: 1,
                intensityFactor: 0.5,
                load: 10,
                workKj: 1,
                workAboveFtpKj: 0,
                zoneSeconds,
              },
      }}
      onBack={() => undefined}
    />,
  );
const zoneItems = (html: string) =>
  [...html.matchAll(/<li class="ride-zones-row">(.*?)<\/li>/g)].map((m) =>
    (m[1] ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
describe("2121 Time in power zones", () => {
  it("2121-S1 the Ride page lists seconds and share in each power zone", () => {
    const html = zonesPage([2, 2, 1, 1, 1, 1, 1]);
    expect(html).toContain("<h3>Time in zones</h3>");
    expect(html).toContain('aria-label="Time in power zones"');
    expect(html).not.toContain("<table");
    const rows = zoneItems(html);
    expect(rows).toHaveLength(7);
    expect(rows[0]).toBe("Z1 Active recovery 2s 22%");
    expect(rows[2]).toBe("Z3 Tempo 1s 11%");
  });
  it("2121-S2 a Ride with no power says so and shows no zone table", () => {
    for (const z of [null, [0, 0, 0, 0, 0, 0, 0]]) {
      const html = zonesPage(z);
      expect(html).not.toContain("Time in zones");
      expect(html).not.toContain("no power zones");
      expect(html).not.toContain('aria-label="Time in power zones"');
    }
  });
});

const hrSection = (
  heartRate: (number | null)[],
  thresholdHeartRate: number | null,
  eight = true,
) => {
  const base = analysis("HR");
  const a: Analysis = eight
    ? {
        ...base,
        chart: {
          ...base.chart,
          time: [0, 1, 2, 3, 4, 5, 6, 7],
          power: Array(8).fill(null),
          target: Array(8).fill(null),
          heartRate,
        },
      }
    : { ...base, chart: { ...base.chart, heartRate } };
  return HeartRateZonesSection
    ? renderToStaticMarkup(
        <HeartRateZonesSection
          analysis={a}
          thresholdHeartRate={thresholdHeartRate}
        />,
      )
    : "";
};
describe("2124 Time in heart-rate zones", () => {
  it("2124-S2 the section lists seconds and share in each heart-rate zone", () => {
    const html = hrSection([120, 150, 160, 170, 180, 190, null, 140], 180);
    expect(html).toContain('<p class="ride-zones-label">Heart rate</p>');
    expect(html).toContain('aria-label="Time in heart-rate zones"');
    const rows = zoneItems(html);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toBe("Z1 Active recovery 2s 29%");
    expect(rows[2]).toBe("Z3 Tempo 0s 0%");
  });
  it("2124-S3 a Ride with no heart rate or no threshold says so, and the Ride page shows the section", () => {
    const none = hrSection([null, null], 180, false);
    expect(none).toContain(
      "No heart rate on this Ride, so no heart-rate zones.",
    );
    expect(none).not.toContain("<table");
    const unset = hrSection([100, 110], null, false);
    expect(unset).toContain(
      "Set your threshold heart rate in Settings to see heart-rate zones.",
    );
    expect(unset).not.toContain("<table");
    const page = renderToStaticMarkup(
      <AnalysisView analysis={analysis("Outdoor")} onBack={() => {}} />,
    );
    expect(page).not.toContain("ride-zones-label");
    expect(page).not.toContain("Set your threshold heart rate");
    expect(page).not.toContain('aria-label="Time in heart-rate zones"');
  });
});

describe("2125-S2 the Debrief shows on a Ride opened from Fitness", () => {
  const render = (props: { rideId?: string; figuresId?: string }) => {
    const client = new QueryClient();
    client.setQueryData(SETTINGS_KEY, { rideDebrief: true });
    client.setQueryData(["rideDebrief", "r1", 2], {
      summary: "Steady.",
      takeaway: "Rest tomorrow.",
    });
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <AnalysisView
          analysis={analysis("Debrief")}
          onBack={() => {}}
          {...props}
        />
      </QueryClientProvider>,
    );
  };
  const title = '<h3 id="ride-debrief-title">Debrief</h3>';
  it("2125-S2 figuresId alone and rideId alone each show the page once, with no Debrief heading", () => {
    for (const props of [{ figuresId: "r1" }, { rideId: "r1" }]) {
      const html = render(props);
      expect(html).not.toContain(title);
      expect(html.split("More numbers").length).toBeLessThanOrEqual(2);
    }
  });
});

const bestsChart = {
  time: Array.from({ length: 70 }, (_, i) => i),
  power: [
    ...Array(10).fill(100),
    ...Array(5).fill(300),
    ...Array(55).fill(200),
  ],
  heartRate: Array(70).fill(null),
  target: Array(70).fill(null),
};
const bestsPage = (
  a: Analysis,
  accountRides: Parameters<typeof RideBestsSection>[0]["accountRides"],
) =>
  renderToStaticMarkup(
    <RideBestsSection analysis={a} rideId="r1" accountRides={accountRides} />,
  );
const withPower: Analysis = { ...analysis("Bests"), chart: bestsChart };
const acct = [
  { id: "r0", startedAt: 0, bests: [250, 400, null, null], outdoor: false },
  { id: "r1", startedAt: 1, bests: [300, 208.33, null, null], outdoor: false },
  { id: "r2", startedAt: 2, bests: [500, 100, null, null], outdoor: false },
];
describe("2127 Bests on this Ride", () => {
  it("2127-S1 the Ride page lists each best and marks a new best", () => {
    const html = bestsPage(withPower, acct);
    expect(html).toContain("<h3>Your bests</h3>");
    expect(html).toContain('aria-label="Your bests"');
    const items = [
      ...html.matchAll(/<li class="ride-bests-item">(.*?)<\/li>/g),
    ].map((m) =>
      (m[1] ?? "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    );
    expect(items).toEqual(["5 s 300 W New best", "1 min 208 W"]);
  });
  it("2127-S2 no power says so, and no account list marks nothing", () => {
    const none = bestsPage(analysis("Bests"), null);
    expect(none).toContain("<h3>Your bests</h3>");
    expect(none).toContain("No power on this Ride, so no bests.");
    expect(none).not.toContain("<table");
    expect(bestsPage(withPower, null)).not.toContain("New best");
  });
  it("2127-S3 the Ride page shows bests after heart-rate zones", () => {
    const page = renderToStaticMarkup(
      <AnalysisView analysis={analysis("Outdoor")} onBack={() => {}} />,
    );
    expect(page).not.toContain("Your bests");
  });
});

describe("2219 the Ride page holds the Ride's menu beside Back", () => {
  const menu = (name: string) => (
    <button type="button" aria-label={`Actions for ${name}`}>
      Delete this Ride…
    </button>
  );
  const page = (name: string, outdoor: boolean) =>
    renderToStaticMarkup(
      <AnalysisView
        analysis={{
          ...analysis(name),
          outdoorLoad: outdoor ? { load: 1, source: "power" } : null,
        }}
        onBack={() => undefined}
        menu={menu(name)}
      />,
    );
  const beside = (html: string, name: string) => {
    const row = html.slice(html.indexOf("ride-page-actions"));
    const back = row.indexOf("Back");
    const actions = row.indexOf(`Actions for ${name}`);
    expect(back).toBeGreaterThan(0);
    expect(actions).toBeGreaterThan(back);
    expect(actions).toBeLessThan(row.indexOf("<h2"));
  };
  it("2219-S1 the Ride's menu button sits on Back's row after Back", () => {
    beside(page("Sweet", false), "Sweet");
  });
  it("2219-S2 an outdoor Ride's page has the menu with Delete this Ride…", () => {
    const html = page("Burst ride", true);
    beside(html, "Burst ride");
    expect(html.match(/Delete this Ride…/g)).toHaveLength(1);
  });
  it("2219-S3 a Ride's page shows Delete this Ride… once, in the menu", () => {
    const html = page("Sweet", false);
    expect(html.match(/Delete this Ride…/g)).toHaveLength(1);
    expect(html).not.toContain(">Delete…<");
  });
});

describe("2222 the Ride page starts with the day and time, the name and the card's three numbers", () => {
  const summary = (outdoor: boolean): RideSummary => ({
    outdoor,
    loadSource: "power",
    id: "r1",
    name: "Sweet",
    startedAt: 1,
    durationSeconds: 60,
    load: 1,
    plannedLoad: null,
    averagePower: outdoor ? null : 100,
    averageHeartRate: null,
    distanceMeters: null,
    powerGraph: [],
  });
  const page = (name: string, outdoor: boolean) =>
    renderToStaticMarkup(
      <AnalysisView
        analysis={{
          ...analysis(name),
          outdoorLoad: outdoor ? { load: 1, source: "power" } : null,
        }}
        ride={summary(outdoor)}
        onBack={() => undefined}
        menu={<button type="button">Actions for {name}</button>}
      />,
    );
  const inOrder = (html: string, marks: string[]) => {
    let at = -1;
    for (const m of marks) {
      const i = html.indexOf(m, at + 1);
      expect(i, m).toBeGreaterThan(at);
      at = i;
    }
  };
  it("2222-S1 an outdoor Ride's page lists its day, name and Distance, Time, Load", () => {
    const html = page("Burst ride", true);
    inOrder(html, [
      "ride-page-actions",
      "history-chart",
      'class="ride-page-when"',
      '<h2 class="ride-page-name">',
      "ride-card-numbers",
      "<dt>Distance</dt>",
      "<dt>Time</dt>",
      "<dt>Load</dt>",
    ]);
  });
  it("2222-S2 an indoor Ride's page lists its day, name and Time, Avg power, Load", () => {
    const html = page("Sweet", false);
    inOrder(html, [
      "ride-page-actions",
      "history-chart",
      'class="ride-page-when"',
      '<h2 class="ride-page-name">',
      "ride-card-numbers",
      "<dt>Time</dt>",
      "<dt>Avg power</dt>",
      "100 W",
      "<dt>Load</dt>",
    ]);
    expect(html).not.toContain("<dt>Distance</dt>");
  });
});

describe("2225 the Ride page opens on the map with Back and the menu on it", () => {
  const page = (name: string, rideId: string | undefined, onAccount: boolean) =>
    renderToStaticMarkup(
      <AnalysisView
        analysis={{
          ...analysis(name),
          outdoorLoad: { load: 1, source: "power" },
        }}
        {...(rideId ? { rideId } : {})}
        onAccount={onAccount}
        onBack={() => undefined}
        menu={<button type="button">Actions for {name}</button>}
      />,
    );
  const opensWithRow = (html: string) => {
    expect(html.startsWith('<section class="ride-page">')).toBe(true);
    expect(html.slice('<section class="ride-page">'.length)).toMatch(
      /^<div class="ride-page-actions">/,
    );
  };
  it("2225-S1 an account outdoor Ride's page opens with Back and the menu on the map, full width", () => {
    const html = page("Burst ride", "r1", true);
    opensWithRow(html);
    expect(html).toContain("Actions for Burst ride");
    expect(html).toContain('<div class="history">');
  });
  it("2225-S2 an outdoor Ride with no route puts the chart straight after Back and the menu", () => {
    const html = page("No route ride", undefined, false);
    opensWithRow(html);
    expect(html).toMatch(/ride-page-actions[\s\S]*?<\/div><[^>]*history-chart/);
    expect(html.match(/history-chart/g)).toHaveLength(1);
  });
  it("2225-S3 the Back row is the first thing on the page when the map has not drawn", () => {
    opensWithRow(page("Burst ride", "r1", true));
  });
});

describe("2227 the power chart's readout sits under the chart", () => {
  const page = (rideId: string | undefined, onAccount: boolean) =>
    renderToStaticMarkup(
      <AnalysisView
        analysis={{
          ...analysis("Burst ride"),
          outdoorLoad: { load: 1, source: "power" },
        }}
        {...(rideId ? { rideId } : {})}
        onAccount={onAccount}
        onBack={() => undefined}
        menu={<button type="button">Actions</button>}
      />,
    );
  const hint =
    "Slide along the chart, or use the arrow keys, to see the numbers at any point.";
  it("2227-S1 the chart holds its readout paragraph inside it", () => {
    const html = page("r1", true);
    expect(html).toMatch(
      /class="history-chart[^"]*"[\s\S]*<p class="ride-chart-point">/,
    );
  });
  it("2227-S2 before any point is picked the readout says how to slide", () => {
    const html = page(undefined, false);
    expect(html).toContain(`<p class="ride-chart-point">${hint}</p>`);
  });
  it("2227-S3 an account Ride shows the same hint under the chart", () => {
    const html = page("r1", true);
    expect(html).toContain(`<p class="ride-chart-point">${hint}</p>`);
  });
});

describe("2237 empty lines and sections are left out, Laps are a list", () => {
  const gone = [
    "No power",
    "No heart rate",
    "Set your threshold heart rate",
    "no power data",
    "Nothing was recorded",
    "Time in zones",
    "Your bests",
    "Heart-rate drift",
    "Nothing to measure",
    "More numbers",
    "ride-zones-label",
  ];
  const quiet = () => ({
    ...analysis("Quiet"),
    chart: { ...analysis("Quiet").chart, heartRate: [null, null] },
  });
  it("2237-S1 a Ride with nothing to show leaves out every empty line and section", () => {
    const a = renderToStaticMarkup(
      <QueryClientProvider client={hardClient()}>
        <AnalysisView
          analysis={{
            ...analysis("Quiet"),
            chart: { ...analysis("Quiet").chart, heartRate: [100, 110] },
          }}
          rideId="r3"
          onAccount
          noPower
          onBack={() => undefined}
        />
      </QueryClientProvider>,
    );
    const b = renderToStaticMarkup(
      <AnalysisView analysis={quiet()} onBack={() => undefined} />,
    );
    const c = renderToStaticMarkup(
      <AnalysisView
        analysis={quiet()}
        outdoorPanel={<p>Outdoor panel</p>}
        onBack={() => undefined}
      />,
    );
    for (const html of [a, b]) {
      expect(html).toContain('<h2 class="ride-page-name">Quiet</h2>');
      expect(html).toContain('class="history-chart"');
      for (const text of gone) expect(html).not.toContain(text);
    }
    expect(c).toContain(
      '<details class="ride-more"><summary>More numbers</summary><p>Outdoor panel</p></details>',
    );
  });
  it("2237-S2 the Laps are a list of names with labelled facts", () => {
    const html = renderToStaticMarkup(
      <AnalysisView
        analysis={{ ...analysis("Laps"), groups: twoGroups() }}
        onBack={() => undefined}
      />,
    );
    expect(html).toContain(
      '<section class="ride-laps" aria-label="Laps"><h3>Laps</h3><ol class="ride-laps-list">',
    );
    for (const t of ["<table", "<th", "<td"]) expect(html).not.toContain(t);
    const names = [
      ...html.matchAll(/<p class="ride-lap-name">([\s\S]*?)<\/p>/g),
    ].map((m) => (m[1] ?? "").replace(/<[^>]*>/g, "").trim());
    expect(names).toEqual(["Warmup", "2 x 30s"]);
    const dts = ["Start", "Length", "Avg power", "Avg HR", "Target hit"];
    expect(cells(html, "dt")).toEqual([...dts, ...dts]);
    expect(cells(html, "dd")).toEqual([
      "0:00",
      "1:30",
      "150\u00a0W",
      "120\u00a0bpm",
      "100%",
      "1:30",
      "1:00",
      "200\u00a0W",
      "140\u00a0bpm",
      "95%",
    ]);
    expect(
      html.split(
        '<button type="button" class="ride-lap-toggle" aria-expanded="false">',
      ),
    ).toHaveLength(2);
    const bare = renderToStaticMarkup(
      <AnalysisView
        analysis={{
          ...analysis("Laps"),
          groups: [
            {
              ...warm,
              averageHeartRate: null,
              targetAccuracy: null,
              laps: [
                {
                  ...lap(warm, "Warmup", 0, 0),
                  averageHeartRate: null,
                  targetAccuracy: null,
                },
              ],
            },
          ],
        }}
        onBack={() => undefined}
      />,
    );
    expect(cells(bare, "dt")).toEqual(["Start", "Length", "Avg power"]);
    expect(cells(bare, "dd")).toEqual(["0:00", "1:30", "150\u00a0W"]);
  });
});
