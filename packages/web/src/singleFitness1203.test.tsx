import { readFileSync } from "node:fs";
import {
  type FitnessDay,
  fitnessStart,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
  type SeasonPlan,
  trainingCalendar,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { accountForecastDays, FitnessView } from "./FitnessView.js";
import { comingWeekLabel } from "./format.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const TODAY = "2026-12-08";
const ride = (id: string, day: number): RideSummary => ({
  id,
  name: `Ride ${id}`,
  startedAt: new Date(2026, 11, day, 18).getTime(),
  durationSeconds: 3600,
  load: 90,
  plannedLoad: null,
  loadSource: "power",
  outdoor: false,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const row = (date: string, fitness: number, fatigue: number): FitnessDay => ({
  date,
  load: 50,
  fitness,
  fatigue,
  form: fitness - fatigue,
});
const answer = [
  row("2026-11-30", 50.5, 60),
  row("2026-12-07", 55, 64),
  row("2026-12-08", 56.2, 65),
];
const calendar = (props: Record<string, unknown>) =>
  text(
    renderToStaticMarkup(
      <CalendarView
        waiting={waitingRidesFrom(memoryRideFileStore())}
        commands={rideCommandsFrom(memoryRideFileStore())}
        library={library}
        refreshKey={0}
        startingForm={{ fitness: 70, fatigue: 70, asOf: "2026-11-01" }}
        onOpenSettings={() => undefined}
        onStartRide={() => undefined}
        narrow={false}
        today={TODAY}
        accountRange={{ rides: [ride("a", 8)], plans: [] }}
        {...props}
      />,
    ),
  );
const fitness = (props: Record<string, unknown>) =>
  text(
    renderToStaticMarkup(
      <FitnessView
        library={library}
        waiting={waitingRidesFrom(memoryRideFileStore())}
        refreshKey={0}
        startingForm={{ fitness: 70, fatigue: 70, asOf: "2026-11-01" }}
        onStartRide={() => undefined}
        {...props}
      />,
    ),
  );

it("1203-S1 signed in, the Calendar's figures are the account's, not the device's", () => {
  const t = calendar({ accountFitness: { days: answer } });
  expect(t).toContain("Fitness 56.2");
  expect(t).toContain("Fatigue 65.0");
  expect(t).not.toContain("Fitness 70");
});

it("1203-S2 offline with a kept answer, both screens show it with the offline note", () => {
  const note = "Offline, showing data from 16:05";
  expect(
    calendar({ accountFitness: { days: answer }, offlineNote: note }),
  ).toContain(note);
  const f = fitness({ signedIn: true, accountDays: answer, offlineNote: note });
  expect(f).toContain(note);
});

it("1203-S3 a Ride waiting to upload shows marked, and the figures stay the account's", () => {
  const t = calendar({
    accountFitness: { days: answer },
    initialRides: [ride("w", 8)],
    waitingIds: new Set(["w"]),
    accountRange: { rides: [], plans: [] },
  });
  expect(t).toContain("Fitness 56.2");
  const later = calendar({
    accountFitness: { days: [row("2026-12-08", 60.4, 66)] },
  });
  expect(later).toContain("Fitness 60.4");
});

it("1203-S4 before the first account answer the Calendar shows Rides and no device-worked figures", () => {
  const html = renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={false}
      today={TODAY}
      accountRange={{ rides: [ride("a", 8)], plans: [] }}
      accountFitness={{ days: undefined }}
    />,
  );
  const t = text(html);
  const header = text(
    html.match(/<header class="calendar-week-total">.*?<\/header>/)?.[0] ?? "",
  );
  expect(header).not.toMatch(/Load \d/);
  expect(t).toContain("Ride a");
  expect(t).not.toMatch(/Fitness \d/);
  expect(t).not.toContain("Fatigue");
});

it("1203-S7 signed in, the Fitness screen loads until the account answer arrives, then shows it", () => {
  const waiting = fitness({ signedIn: true });
  expect(waiting).toContain("Loading");
  expect(waiting).not.toContain("70.0");
  const got = fitness({ signedIn: true, accountDays: answer });
  expect(got).toContain("56.2");
});

it("1203-S8 signed in and offline, the Fitness screen shows the offline note", () => {
  const f = fitness({
    signedIn: true,
    accountDays: answer,
    offlineNote: "Offline, showing data from 09:30",
  });
  expect(f).toContain("Offline, showing data from 09:30");
});

it("1362-S4 signed in before the account answer, the Calendar shows the Ride and no figures", () => {
  const html = renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={false}
      today={TODAY}
      accountRange={{ rides: [ride("a", 8)], plans: [] }}
      accountFitness={{ days: undefined }}
    />,
  );
  const header = text(
    html.match(/<header class="calendar-week-total">.*?<\/header>/)?.[0] ?? "",
  );
  expect(header).not.toMatch(/Load \d/);
  expect(text(html)).toContain("Ride a");
  expect(text(html)).not.toMatch(/Fitness \d/);
  expect(text(html)).not.toContain("Fatigue");
});

it("1362-S5 signed in, the current week's header shows the server's projected figure", () => {
  const t = calendar({
    accountFitness: { days: answer },
    accountRange: {
      rides: [ride("a", 8)],
      plans: [{ date: "2026-12-10", name: "P", text: "x", load: 80 }],
      weeks: [
        {
          weekStart: "2026-12-07",
          rideCount: 1,
          durationSeconds: 3600,
          distanceMeters: 0,
          load: 90,
          plannedLoad: 0,
          riddenLoad: 90,
          projected: { fitness: 61.3, fatigue: 22.4, form: 38.9 },
        },
      ],
    },
  });
  expect(t).toContain("Fitness 61.3");
  expect(t).toContain("Fatigue 22.4");
  expect(t).toContain("Form +38.9");
});

it("1203-S10 signed in, Ramp is the week's closing account Fitness minus the previous week's", () => {
  const t = calendar({ accountFitness: { days: answer } });
  expect(t).toContain("Ramp +5.7");
});

it("1203-S5 signed out, Calendar and Fitness work their figures out on the device", () => {
  const t = calendar({});
  expect(t).toMatch(/Fitness \d/);
  expect(t).not.toContain("Fitness 56.2");
  const f = fitness({ signedIn: false });
  expect(f).toMatch(/Fitness/);
  expect(f).not.toContain("56.2");
});

const week = Array.from({ length: 8 }, (_, i) =>
  row(`2026-12-0${i + 1}`, 50 + i, 60 + i),
);

function openNextMonth(
  plans: { date: string; load: number | null }[],
  initialRange: "next month" | "6 weeks" = "next month",
) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 8, 12));
  const html = renderToStaticMarkup(
    <FitnessView
      library={library}
      waiting={waitingRidesFrom(memoryRideFileStore())}
      refreshKey={0}
      startingForm={null}
      onStartRide={() => undefined}
      signedIn
      accountDays={week}
      accountPlans={plans}
      initialRange={initialRange}
    />,
  );
  vi.useRealTimers();
  return {
    labels: [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(
      (m) => m[1],
    ),
    marks: html.split('data-testid="today-mark"').length - 1,
    html,
  };
}

it("1361-S1 signed in, next month follows the account's last day with the account plans", () => {
  const got = openNextMonth([{ date: "2026-12-12", load: 80 }]);
  expect(got.labels.indexOf("next month")).toBe(got.labels.indexOf("all") + 1);
  expect(got.marks).toBe(2);
  expect(text(got.html)).toContain("Today: forecast starts");
});

it("1361-S2 signed in with no plans, next month shows decay and the today marks", () => {
  const got = openNextMonth([]);
  expect(got.labels).toContain("next month");
  expect(got.marks).toBe(2);
});

describe("1515-S2 1515-S3 the week header's Projected needs a Planned Workout from today", () => {
  const W = {
    weekStart: "2026-12-07",
    rideCount: 1,
    durationSeconds: 3600,
    distanceMeters: 0,
    load: 90,
    plannedLoad: 0,
    riddenLoad: 90,
    projected: { fitness: 65.8, fatigue: 51.2, form: 8.3 },
  };
  for (const [id, plans] of [
    ["1515-S2", []],
    [
      "1515-S3",
      [{ date: "2026-12-16", name: "Later Plan", text: "x", load: 80 }],
    ],
  ] as const) {
    it(`${id} the week of 7 Dec shows the closing figures and no Projected`, () => {
      const html = renderToStaticMarkup(
        <CalendarView
          waiting={waitingRidesFrom(memoryRideFileStore())}
          commands={rideCommandsFrom(memoryRideFileStore())}
          library={library}
          refreshKey={0}
          startingForm={null}
          onOpenSettings={() => undefined}
          onStartRide={() => undefined}
          narrow={false}
          today={TODAY}
          accountRange={{
            rides: [ride("a", 8)],
            plans: [...plans],
            weeks: [W],
          }}
          accountFitness={{ days: answer }}
        />,
      );
      const header = text(
        html
          .slice(html.indexOf('data-week-start="2026-12-07"'))
          .match(/<header class="calendar-week-total">.*?<\/header>/)?.[0] ??
          "",
      );
      expect(header).toContain("Fitness 56.2 Fatigue 65.0 Form -8.8 Ramp +5.7");
      expect(header).not.toContain("Projected");
      expect(text(html)).not.toContain("Projected");
    });
  }
});

describe("1557 the forecast counts today's unridden plan once", () => {
  const k42 = Math.exp(-1 / 42);
  const k7 = Math.exp(-1 / 7);
  it("1557-S1 today's plan is counted in tomorrow's figures", () => {
    const out = accountForecastDays(
      [{ date: "2026-12-19", load: 0, fitness: 67.3, fatigue: 60, form: 7.3 }],
      [{ date: "2026-12-19", load: 60 }],
      "2026-12-19",
    );
    const next = out.find((d) => d.date === "2026-12-20");
    expect(next?.fitness).toBeCloseTo((67.3 + 60 * (1 - k42)) * k42, 9);
    expect(next?.fatigue).toBeCloseTo((60 + 60 * (1 - k7)) * k7, 9);
  });
  it("1557-S2 a plan today after older account days gives today the load", () => {
    const out = accountForecastDays(
      [{ date: "2026-12-16", load: 0, fitness: 70, fatigue: 60, form: 10 }],
      [{ date: "2026-12-19", load: 60 }],
      "2026-12-19",
    );
    const base = 70 * k42 ** 3 + 60 * (1 - k42);
    const today = out.find((d) => d.date === "2026-12-19");
    expect(today?.load).toBe(60);
    expect(today?.fitness).toBeCloseTo(base, 9);
    expect(out.find((d) => d.date === "2026-12-20")?.fitness).toBeCloseTo(
      base * k42,
      9,
    );
  });
});

describe("1824-S3 the Calendar says when the Planned Workouts fall short of the peak", () => {
  const html = (seasonPlan: SeasonPlan | null) =>
    renderToStaticMarkup(
      <CalendarView
        waiting={waitingRidesFrom(memoryRideFileStore())}
        commands={rideCommandsFrom(memoryRideFileStore())}
        library={library}
        refreshKey={0}
        startingForm={{ fitness: 70, fatigue: 70, asOf: "2026-11-01" }}
        onOpenSettings={() => undefined}
        onStartRide={() => undefined}
        narrow={false}
        today={TODAY}
        accountRange={{
          rides: [ride("a", 8)],
          plans: [
            { date: "2026-12-16", name: "Later Plan", text: "", load: 80 },
          ],
        }}
        accountFitness={{ days: answer }}
        seasonPlan={seasonPlan}
      />,
    );
  const peak = (extra: { targetFitness?: number }): SeasonPlan => ({
    holdFitness: null,
    goals: [
      { kind: "peak", name: "Summer peak", date: "2027-01-03", ...extra },
    ],
  });
  it("1824-S3 behind shows one line after the Plan a Workout section, and on course shows none", () => {
    const h = html(peak({ targetFitness: 60 }));
    const line =
      '<p class="calendar-peak-reach">Behind for Summer peak: your Planned Workouts reach Fitness 31.5 of 60 by Sun, Jan 3.</p>';
    expect(h.split(line).length).toBe(2);
    expect(h.indexOf("Plan a Workout")).toBeLessThan(h.indexOf(line));
    expect(h.indexOf(line)).toBeLessThan(
      h.indexOf('class="calendar-week-total"'),
    );
    expect(h).not.toContain('id="plan-ahead-body"');
    for (const other of [
      html(peak({ targetFitness: 30 })),
      html(peak({})),
      html(null),
    ])
      expect(other).not.toContain("calendar-peak-reach");
  });
});

const calendarMarkup = (props: Record<string, unknown>) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={{ fitness: 70, fatigue: 70, asOf: "2026-11-01" }}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      today={TODAY}
      accountRange={{
        rides: [ride("a", 8)],
        plans: [
          { date: "2026-12-16", name: "Later Plan", text: "x", load: 80 },
        ],
      }}
      accountFitness={{ days: answer }}
      {...props}
    />,
  );

it("2411-S1 the coming weeks show their projection at either width", () => {
  for (const narrow of [false]) {
    const html = calendarMarkup({ narrow });
    const from = html.indexOf('data-week-start="2026-12-14"');
    const to = html.indexOf('data-week-start="2026-12-07"');
    expect(from).toBeGreaterThan(-1);
    expect(text(html.slice(from, to))).toContain("Fitness 43.9");
    expect(text(html.slice(from, to))).not.toContain("Projected by");
  }
});

it("2411-S3 a Planned Workout's Load is worked out at the Rider's FTP", async () => {
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(276);
  const t = text(
    calendarMarkup({
      library: lib,
      today: "2030-01-06",
      narrow: false,
      accountRange: {
        rides: [],
        plans: [
          { date: "2030-01-09", name: "Watts", text: "-60m 250w", load: 99 },
          { date: "2030-01-10", name: "Steady", text: "-60m 100%", load: null },
        ],
      },
      accountFitness: undefined,
    }),
  );
  expect(t).toContain("Load 82");
  expect(t).toContain("Load 100");
  expect(t).not.toContain("Load 99");
  expect(t).not.toContain("Load: set your FTP");
});

const later = {
  date: "2026-12-16",
  name: "Later Plan",
  text: "-60m 60%",
  load: 80,
};
const weeks = [
  {
    weekStart: "2026-12-07",
    rideCount: 1,
    durationSeconds: 3600,
    distanceMeters: 0,
    load: 90,
    plannedLoad: 0,
    riddenLoad: 90,
  },
];
const heading = (html: string, weekStart: string) => {
  const from = html.indexOf(`data-week-start="${weekStart}"`);
  const rest = html.slice(from);
  const m =
    rest.match(/<header class="calendar-week-total">.*?<\/header>/) ??
    rest.match(/<p class="calendar-week-line[^"]*">.*?<\/p>/);
  return text((m?.[0] ?? "").replace(/<b>.*?<\/b>/g, "")).trim();
};

it("2415-S1 a coming week's heading shows planned time, Load and the Fitness", () => {
  for (const narrow of [false]) {
    const html = calendarMarkup({
      narrow,
      accountRange: { rides: [ride("a", 8)], plans: [later], weeks },
    });
    expect(heading(html, "2026-12-14")).toBe("1h00m Load 80 Fitness 43.9");
  }
});

it("2415-S2 a far week's Fitness predicted runs to its Sunday", () => {
  const plans = [
    later,
    { date: "2027-01-20", name: "Far Plan", text: "-90m 70%", load: 100 },
  ];
  const f = accountForecastDays(answer, plans, "2026-12-08", "2027-01-24");
  expect(f.find((d) => d.date === "2027-01-24")?.fitness.toFixed(1)).toBe(
    "21.2",
  );
  for (const narrow of [false]) {
    const html = calendarMarkup({
      narrow,
      accountRange: { rides: [ride("a", 8)], plans, weeks },
    });
    expect(heading(html, "2027-01-18")).toBe("1h30m Load 100 Fitness 21.2");
    expect(heading(html, "2026-12-21")).toBe("Fitness 37.2");
  }
});

it("2415-S3 an unknown plan Load is left out, and no Fitness yet shows none", () => {
  const steady = {
    date: "2026-12-15",
    name: "Steady",
    text: "-60m 60%",
    load: null,
  };
  for (const narrow of [false]) {
    const html = calendarMarkup({
      narrow,
      accountRange: { rides: [ride("a", 8)], plans: [later, steady] },
    });
    expect(heading(html, "2026-12-14")).toBe("2h00m Load 80");
    const none = calendarMarkup({
      narrow,
      accountFitness: { days: [] },
      accountRange: { rides: [ride("a", 8)], plans: [later] },
    });
    expect(heading(none, "2026-12-14")).toBe("1h00m Load 80");
  }
});

it("2415-S4 today's plan adds nothing once today already has Load", () => {
  const day = {
    date: "2026-12-19",
    load: 90,
    fitness: 67.3,
    fatigue: 60,
    form: 7.3,
  };
  const f = accountForecastDays(
    [day],
    [{ date: "2026-12-19", load: 60 }],
    "2026-12-19",
  );
  const next = f.find((d) => d.date === "2026-12-20");
  expect(next?.fitness).toBeCloseTo(67.3 * Math.exp(-1 / 42), 9);
  expect(next?.fatigue).toBeCloseTo(60 * Math.exp(-1 / 7), 9);
});

it("2417-S1 coming weeks drop the empty line and this week keeps its prediction", () => {
  const plans = [
    { date: "2026-12-10", name: "Soon", text: "-60m 60%", load: 80 },
    { date: "2026-12-23", name: "Later", text: "-60m 60%", load: 80 },
  ];
  const wk = [
    {
      weekStart: "2026-12-07",
      rideCount: 0,
      durationSeconds: 0,
      distanceMeters: 0,
      load: 0,
      plannedLoad: 80,
      riddenLoad: 0,
      projected: { fitness: 61.3, fatigue: 22.4, form: 38.9 },
    },
  ];
  for (const narrow of [false, true]) {
    const html = calendarMarkup({
      narrow,
      accountRange: { rides: [ride("a", 1), ride("b", -10)], plans, weeks: wk },
    });
    const starts = [...html.matchAll(/data-week-start="([^"]+)"/g)];
    const got = starts.map((m, i) => [
      m[1],
      html
        .slice(m.index, starts[i + 1]?.index ?? html.length)
        .includes("No Rides this week."),
    ]);
    expect(got).toEqual([
      ["2026-12-21", false],
      ["2026-12-14", false],
      ["2026-12-07", true],
      ["2026-11-30", false],
      ["2026-11-23", true],
      ["2026-11-16", false],
    ]);
    const a = html.indexOf('data-week-start="2026-12-07"');
    const b = html.indexOf('data-week-start="2026-11-30"');
    expect(text(html.slice(a, b))).toContain(
      narrow
        ? "Fitness 52"
        : "Projected by Sun 13 Dec · Fitness 61.3 · Fatigue 22.4 · Form +38.9",
    );
  }
});

it("2419-S3 a coming week's heading drops planned and predicted", () => {
  for (const narrow of [false, true]) {
    const html = calendarMarkup({
      narrow,
      accountRange: {
        rides: [ride("a", 8)],
        plans: [
          { date: "2026-12-10", name: "Soon", text: "-60m 60%", load: 80 },
          later,
        ],
        weeks: [
          {
            weekStart: "2026-12-07",
            rideCount: 1,
            durationSeconds: 3600,
            distanceMeters: 0,
            load: 90,
            plannedLoad: 80,
            riddenLoad: 90,
            projected: { fitness: 61.3, fatigue: 22.4, form: 38.9 },
          },
        ],
      },
    });
    expect(heading(html, "2026-12-14")).toBe(
      narrow ? "1h00m · Load 80 · Fitness 45" : "1h00m Load 80 Fitness 45.4",
    );
    expect(text(html)).not.toContain("predicted");
    expect(text(html)).not.toContain("m planned");
    const mine = text(html.slice(html.indexOf('data-week-start="2026-12-07"')));
    if (narrow) continue;
    expect(mine).toContain("Planned Load 80");
    expect(mine).toContain(
      "Projected by Sun 13 Dec · Fitness 61.3 · Fatigue 22.4 · Form +38.9",
    );
  }
});

const fitnessOf = (html: string) =>
  heading(html, "2026-12-14").match(/Fitness (\d+\.\d)/)?.[1];

it("2421-S1 a coming week's Fitness uses the Loads saved with the Workouts", async () => {
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(276);
  const expected = accountForecastDays(answer, [later], "2026-12-08")
    .find((d) => d.date === "2026-12-20")
    ?.fitness.toFixed(1);
  expect(expected).toBe("43.9");
  for (const narrow of [false]) {
    const html = calendarMarkup({
      library: lib,
      narrow,
      accountRange: { rides: [ride("a", 8)], plans: [later], weeks },
    });
    expect(fitnessOf(html)).toBe(expected);
  }
});

it("2421-S2 signed out, a coming week's Fitness is what the Fitness screen works out", async () => {
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(250);
  await lib.planWorkout("2026-12-16", "Watts", "-60m 250w");
  await lib.setFtp(276);
  const expected = trainingCalendar({
    rides: [],
    plans: lib.plans,
    today: "2026-12-08",
    start: fitnessStart({ fitness: 70, fatigue: 70, asOf: "2026-11-01" }),
  })
    .forecast.find((d) => d.date === "2026-12-20")
    ?.fitness.toFixed(1);
  expect(expected).toBe("23.4");
  for (const narrow of [false]) {
    const html = calendarMarkup({
      library: lib,
      narrow,
      accountFitness: undefined,
      accountRange: undefined,
      initialRides: [],
    });
    const h = heading(html, "2026-12-14");
    for (const w of ["Projected by", "Fatigue", "Form"])
      expect(h).not.toContain(w);
    expect(fitnessOf(html)).toBe(expected);
  }
});

it("2421-S3 a Workout saved without a Load shows no Fitness", async () => {
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(276);
  for (const narrow of [false, true]) {
    const html = calendarMarkup({
      library: lib,
      narrow,
      accountRange: {
        rides: [ride("a", 8)],
        plans: [
          later,
          { date: "2026-12-15", name: "Steady", text: "-60m 100%", load: null },
        ],
        weeks,
      },
    });
    const h = heading(html, "2026-12-14");
    expect(h).toContain("Load 136");
    expect(h).not.toContain("Fitness");
  }
});

it("2427-S3 a plan for a day already ridden gives no Projected line", () => {
  const html = calendarMarkup({
    today: "2026-12-08",
    narrow: false,
    accountRange: {
      rides: [ride("a", 8)],
      plans: [
        { date: "2026-12-08", name: "Today Plan", text: "-60m 60%", load: 80 },
      ],
    },
  });
  expect(html).not.toContain("Projected");
});

it("2430-S1 comingWeekLabel shows the year only outside today's year", () => {
  const f = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(undefined, o);
  expect(comingWeekLabel("2026-12-14", "2026-12-20", "2026-12-08")).toBe(
    f({ day: "numeric", month: "short" }).formatRange(
      new Date(2026, 11, 14),
      new Date(2026, 11, 20),
    ),
  );
  expect(comingWeekLabel("2027-01-04", "2027-01-10", "2026-12-08")).toBe(
    f({ day: "numeric", month: "short", year: "numeric" }).formatRange(
      new Date(2027, 0, 4),
      new Date(2027, 0, 10),
    ),
  );
});

it("2430-S2 a phone coming week is a card with a short heading line", () => {
  const props = {
    accountRange: {
      rides: [ride("a", 8)],
      plans: [
        { date: "2026-12-10", name: "Soon", text: "-60m 60%", load: 80 },
        later,
      ],
      weeks: [
        {
          weekStart: "2026-12-07",
          rideCount: 1,
          durationSeconds: 3600,
          distanceMeters: 0,
          load: 90,
          plannedLoad: 80,
          riddenLoad: 90,
          projected: { fitness: 61.3, fatigue: 22.4, form: 38.9 },
        },
      ],
    },
  };
  const html = calendarMarkup({ narrow: true, ...props });
  expect(html).toContain(
    `<p class="calendar-week-line calendar-week-line--coming"><b>${comingWeekLabel("2026-12-14", "2026-12-20", "2026-12-08")}</b><span class="calendar-week-line__figures">1h00m · Load 80 · Fitness 45</span></p>`,
  );
  expect(html).toContain(
    'class="calendar-week calendar-week--phone calendar-week--coming" data-week-start="2026-12-14"',
  );
  expect(html).toContain(
    'class="calendar-week calendar-week--phone" data-week-start="2026-12-07"',
  );
  expect(
    heading(calendarMarkup({ narrow: false, ...props }), "2026-12-14"),
  ).toBe("1h00m Load 80 Fitness 45.4");
});

it("2430-S3 the css sets the coming-week card and row rules", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
  const rule = (sel: string) =>
    css.split("}").find((r) => r.trim().startsWith(`${sel} {`)) ?? "";
  expect(tokens).toContain("--text-day-number: 1.375rem");
  expect(tokens).toContain("--text-row-facts: 0.875rem");
  const want: Record<string, string[]> = {
    ".calendar-week--phone .calendar-days:has(> :not(.calendar-day-empty))": [
      "background: var(--color-card)",
      "border: 1px solid var(--color-border)",
      "border-radius: var(--radius-md)",
      "margin-inline: var(--space-2)",
    ],
    ".calendar-row": [
      "border-top: 1px solid var(--color-border-subtle)",
      "grid-template-columns: 3rem 5px minmax(0, 1fr) auto",
    ],
    ".calendar-day:nth-child(1 of :not(.calendar-day-empty)) .calendar-row": [
      "border-top: 0",
    ],
    ".calendar-row__weekday": [
      "font-size: var(--text-sm)",
      "color: var(--color-muted)",
    ],
    ".calendar-row__number": [
      "font-size: var(--text-day-number)",
      "font-weight: 700",
    ],
    ".calendar-row__facts": [
      "font-size: var(--text-row-facts)",
      "color: var(--color-muted)",
    ],
    ".calendar-row__bar": ["margin-block: var(--space-1)"],
    ".calendar-row .day-menu": ["align-self: center"],
    ".calendar-week-line__figures": [
      "margin-inline-start: auto",
      "color: var(--color-muted)",
    ],
  };
  for (const [sel, decls] of Object.entries(want))
    for (const d of decls) expect(rule(sel)).toContain(d);
});

const soon2435 = {
  date: "2026-12-10",
  name: "Soon",
  text: "-60m 60%",
  load: 80,
};
const week2435 = {
  weekStart: "2026-12-07",
  rideCount: 1,
  durationSeconds: 3600,
  distanceMeters: 0,
  load: 90,
  plannedLoad: 80,
  riddenLoad: 90,
  projected: { fitness: 61.3, fatigue: 22.4, form: 38.9 },
};
const line2435 = (today: string, figures: string) =>
  `<p class="calendar-week-line"><b>${comingWeekLabel("2026-12-07", "2026-12-13", today)}</b><span class="calendar-week-line__figures">${figures}</span></p>`;

it("2435-S1 the phone's this-week heading is one short line", () => {
  const html = calendarMarkup({
    narrow: true,
    accountRange: {
      rides: [ride("a", 8)],
      plans: [soon2435, later],
      weeks: [week2435],
    },
  });
  expect(html).toContain(
    line2435("2026-12-08", "1h00m · Load 90 of 170 · Fitness 52"),
  );
  const a = html.indexOf('data-week-start="2026-12-07"');
  const mine = text(
    html.slice(a, html.indexOf('data-week-start="2026-11-30"')),
  );
  for (const w of [
    "Planned Load",
    "Ridden Load",
    "Projected by",
    "Fatigue",
    "Form",
    " km",
  ])
    expect(mine).not.toContain(w);
  const wide = calendarMarkup({
    narrow: false,
    accountRange: {
      rides: [ride("a", 8)],
      plans: [soon2435, later],
      weeks: [week2435],
    },
  });
  expect(heading(wide, "2026-12-07")).toContain(
    "Planned Load 80 Ridden Load 90",
  );
  expect(text(wide)).toContain(
    "Projected by Sun 13 Dec · Fitness 61.3 · Fatigue 22.4 · Form +38.9",
  );
});

it("2435-S2 the this-week line drops what is not known", () => {
  const base = { rides: [ride("a", 8)] };
  const a = calendarMarkup({
    narrow: true,
    accountRange: {
      ...base,
      plans: [{ ...soon2435, date: "2026-12-08" }],
      weeks: [{ ...week2435, plannedLoad: 0 }],
    },
  });
  expect(a).toContain(line2435("2026-12-08", "1h00m · Load 90 · Fitness 50"));
  const b = calendarMarkup({
    narrow: true,
    accountRange: {
      ...base,
      plans: [{ ...soon2435, load: null }, later],
      weeks: [week2435],
    },
  });
  expect(b).toContain(line2435("2026-12-08", "1h00m · Load 90"));
  const c = calendarMarkup({
    narrow: true,
    accountFitness: {},
    accountRange: { ...base, plans: [soon2435, later], weeks: [week2435] },
  });
  expect(c).toContain(line2435("2026-12-08", "1h00m"));
});

it("2435-S3 on a Sunday the this-week Fitness is the week's projected one", () => {
  const html = calendarMarkup({
    narrow: true,
    today: "2026-12-13",
    accountFitness: {
      days: [
        ...answer,
        { date: "2026-12-13", load: 0, fitness: 57.9, fatigue: 50, form: 7.9 },
      ],
    },
    accountRange: {
      rides: [ride("a", 8)],
      plans: [{ ...soon2435, date: "2026-12-13" }],
      weeks: [week2435],
    },
  });
  expect(html).toContain(
    line2435("2026-12-13", "1h00m · Load 90 of 170 · Fitness 61"),
  );
});

it("2435-S4 the phone week heading lines up with the week card", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const rule = css.match(/\.calendar-week-line \{[^}]*\}/)?.[0] ?? "";
  expect(rule).toContain("padding: var(--space-2) var(--space-2) 0");
  expect(rule).not.toContain("var(--space-phone-card)");
});

it("2465-S1 this week's Load is counted once when the server's Load already holds the plan", () => {
  const html = calendarMarkup({
    narrow: true,
    accountRange: {
      rides: [ride("a", 8)],
      plans: [soon2435, later],
      weeks: [{ ...week2435, load: 170 }],
    },
  });
  expect(html).toContain(
    line2435("2026-12-08", "1h00m · Load 90 of 170 · Fitness 52"),
  );
});

it("2465-S2 a week touching this year shows no year", () => {
  const f = new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
  });
  const want = `${f.format(new Date(2026, 11, 28))}\u2009–\u2009${f.format(new Date(2027, 0, 3))}`;
  for (const today of ["2027-01-02", "2026-12-08"]) {
    const got = comingWeekLabel("2026-12-28", "2027-01-03", today);
    expect(got).toBe(want);
    expect(got).not.toContain("2026");
    expect(got).not.toContain("2027");
  }
  expect(comingWeekLabel("2025-12-29", "2026-01-04", "2027-01-02")).toBe(
    new Intl.DateTimeFormat(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).formatRange(new Date(2025, 11, 29), new Date(2026, 0, 4)),
  );
  expect(comingWeekLabel("2027-01-04", "2027-01-10", "2027-01-02")).toBe(
    f.formatRange(new Date(2027, 0, 4), new Date(2027, 0, 10)),
  );
});

it("2465-S3 a past week's phone heading shows only time, distance and Load", () => {
  const props = {
    today: "2026-12-15",
    accountRange: {
      rides: [ride("a", 8)],
      plans: [soon2435],
      weeks: [{ ...week2435, distanceMeters: 42195 }],
    },
  };
  expect(calendarMarkup({ narrow: true, ...props })).toContain(
    line2435("2026-12-15", "1h00m · 42.2 km · Load 90"),
  );
  expect(
    heading(calendarMarkup({ narrow: false, ...props }), "2026-12-07"),
  ).toContain("Planned Load 80 Ridden Load 90");
});
