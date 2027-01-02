import { readFileSync } from "node:fs";
import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type PlannedWorkout,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { comingWeekLabel, dayLabel, weekRangeLabel } from "./format.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
await library.setFtp(200);
const ride: RideSummary = {
  outdoor: false,
  loadSource: "power",
  id: "r1",
  name: "Sweet",
  startedAt: new Date(2030, 0, 8, 8).getTime(),
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};

const html = (narrow: boolean) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={narrow}
      today="2030-01-12"
      initialRides={[ride]}
    />,
  );

const phoneHtml = (
  rides: RideSummary[],
  extra: Partial<Parameters<typeof CalendarView>[0]> = {},
) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow
      today="2030-01-12"
      initialRides={rides}
      {...extra}
    />,
  );

it("2160-S1 on the phone a Ride is a large card with its day and time, name and three numbers", () => {
  const when = new Date(2030, 0, 8, 8).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const out = phoneHtml([ride]);
  expect(out).toContain(
    `<button type="button" class="card calendar-phone-ride card--select"><span class="ride-card-when">${when}</span><span class="ride-card-title"><b>Sweet</b></span><dl class="card__facts ride-card-numbers"><div><dt>Time</dt><dd>1h00m</dd></div><div><dt>Avg power</dt><dd>150 W</dd></div><div><dt>Load</dt><dd>50</dd></div></dl></button>`,
  );
  for (const bad of ["Avg HR", "Distance", "card--compact", "ride-load-tag"])
    expect(out).not.toContain(bad);
  const wide = html(false);
  expect(wide).toContain('class="card calendar-desk-ride card--select"');
  expect(wide).not.toContain("calendar-phone-ride");
});

it("2160-S2 the phone card of an outdoor Ride shows Distance, Time and Load, after the title, the graph", () => {
  const hills: RideSummary = {
    ...ride,
    id: "o1",
    name: "Hills",
    outdoor: true,
    loadSource: "power",
    plannedLoad: null,
    averageHeartRate: null,
    startedAt: new Date(2030, 0, 10, 9).getTime(),
    durationSeconds: 5400,
    load: 80,
    averagePower: null,
    distanceMeters: 42195,
    powerGraph: [{ percentOfFtp: 80, zone: 1 }],
  };
  const out = phoneHtml([ride, hills], {
    justFinishedId: "o1",
    syncStates: new Map([["o1", { kind: "refused", reason: "Bad Ride." }]]),
  });
  const a = out.indexOf("Hills");
  expect(a).toBeGreaterThan(-1);
  expect(a).toBeLessThan(out.indexOf("Sweet"));
  const card = out.slice(out.indexOf('<span class="ride-card-when">', 0));
  const hillsCard = card.slice(0, card.indexOf("</button>"));
  const order = [
    'class="ride-card-when"',
    "<b>Hills</b>",
    "Just finished",
    '<svg viewBox="0 0 100 24" preserveAspectRatio="none" class="calendar-graph"',
    'fill="var(--color-zone-2)"',
    '<dl class="card__facts ride-card-numbers"><div><dt>Distance</dt><dd>42.2 km</dd></div><div><dt>Time</dt><dd>1h30m</dd></div><div><dt>Load</dt><dd>80</dd></div></dl>',
  ].map((t) => hillsCard.indexOf(t));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((x, y) => x - y)).toEqual(order);
  expect(hillsCard).not.toContain("Outdoor");
});

const outdoor: RideSummary = {
  ...ride,
  id: "o1",
  name: "Outdoor Ride 2030-01-10",
  outdoor: true,
  startedAt: new Date(2030, 0, 10, 9).getTime(),
  durationSeconds: 5400,
  load: 80,
  averagePower: null,
  distanceMeters: 42195,
  powerGraph: [{ percentOfFtp: 80, zone: 1 }],
};
const refused = new Map([
  ["o1", { kind: "refused" as const, reason: "Bad Ride." }],
]);
const planAhead =
  '<section class="plan-calendar" aria-label="Plan a Workout" hidden="">';

it("2182-S1 the phone Calendar has no account button, week box, loose dot or dated name", () => {
  const out = phoneHtml([ride, outdoor], { syncStates: refused });
  const time = new Date(2030, 0, 10, 9).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  expect(out).not.toContain("screen-header__account");
  expect(out).toContain(planAhead);
  expect(out).toContain('class="calendar-week calendar-week--phone"');
  expect(out).toContain(
    `<p class="calendar-week-line"><b>${comingWeekLabel("2030-01-07", "2030-01-13", "2030-01-12")}</b><span class="calendar-week-line__figures">2h30m · Load 130</span></p>`,
  );
  for (const bad of [
    "calendar-week-total",
    "calendar-week-fitness",
    "data-sync-dot",
    "<b>Outdoor Ride 2030-01-10</b>",
  ])
    expect(out).not.toContain(bad);
  expect(out).toContain("<b>Outdoor Ride</b>");
  expect(out).toContain("<b>Sweet</b>");
  expect(out).toContain(
    `<span class="ride-card-when">${time} · Refused: Bad Ride.</span>`,
  );
  expect(out).toMatch(
    /<span class="ride-card-when">[^<]*\d[^<]*(AM|PM|am|pm)?<\/span><span class="ride-card-title"><b>Sweet/,
  );
});

it("2182-S2 the big screen keeps the account button, week header, dot and full name", () => {
  const out = phoneHtml([ride, outdoor], {
    syncStates: refused,
    narrow: false,
  });
  expect(out).toContain("screen-header__account");
  expect(out).toContain(planAhead);
  expect(out.match(/<header class="calendar-week-total">/g)).toHaveLength(1);
  expect(out).toContain('<span class="calendar-week-fitness">');
  expect(out).toContain('data-sync-dot="red"');
  expect(out).toContain("<b>Outdoor Ride 2030-01-10</b>");
  expect(out).not.toContain("calendar-week--phone");
  expect(out).not.toContain("calendar-week-line");
});

it("2240-S2 the big screen Ride card is a roomy card with three numbers and today's day marked", () => {
  const out = phoneHtml([ride, outdoor], {
    syncStates: refused,
    narrow: false,
    today: "2030-01-10",
  });
  expect(out).toContain(
    '<button type="button" class="card calendar-desk-ride card--select"><span class="ride-card-title"><b>Sweet</b></span><dl class="card__facts ride-card-numbers"><div><dt>Time</dt><dd>1h00m</dd></div><div><dt>Avg power</dt><dd>150 W</dd></div><div><dt>Load</dt><dd>50</dd></div></dl></button>',
  );
  expect(
    out.split('<div class="calendar-day calendar-day--today" data-date="'),
  ).toHaveLength(2);
  expect(out).toContain(
    '<b>Outdoor Ride 2030-01-10</b><span class="sync-dot" data-sync-dot="red"',
  );
  expect(out).toContain(
    '<dl class="card__facts ride-card-numbers"><div><dt>Distance</dt><dd>42.2 km</dd></div><div><dt>Time</dt><dd>1h30m</dd></div><div><dt>Load</dt><dd>80</dd></div></dl></button>',
  );
  for (const bad of ["card--compact", "Avg HR", "ride-load-tag", ">Outdoor<"])
    expect(out).not.toContain(bad);
  expect(
    readFileSync(new URL("./calendar.css", import.meta.url), "utf8"),
  ).toContain(
    ".calendar-week-total .calendar-week-fitness {\n  font-size: var(--text-xs);\n  color: var(--color-muted);\n}",
  );
});

const planLibrary = async (plans: [string, string][]) => {
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(200);
  for (const [date, name] of plans)
    await lib.planWorkout(date, name, "-20m 75%");
  return lib;
};

it("2185-S1 on the phone today's Workout is a large card above the Rides with one Ride button", async () => {
  const lib = await planLibrary([["2030-01-12", "Today tempo"]]);
  const out = phoneHtml([ride], { library: lib, onRidePlan: () => undefined });
  expect(out).not.toContain("today-workout");
  const row = dayCut(out, "2030-01-12");
  const order = [
    "<b>Today tempo</b>",
    'aria-label="Power over the Workout, coloured by Zone"',
    '<button aria-label="Ride Today tempo" type="button" class="btn btn--primary calendar-row__ride">Ride</button>',
    "<details",
  ].map((t) => row.indexOf(t));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((x, y) => x - y)).toEqual(order);
  expect(out.split('aria-label="Ride Today tempo"').length - 1).toBe(1);

  expect(phoneHtml([ride])).not.toContain("today-workout");
  const tomorrow = await planLibrary([["2030-01-13", "Tomorrow"]]);
  const other = phoneHtml([ride], { library: tomorrow });
  expect(other).not.toContain("today-workout");
  expect(other).toContain("<b>Tomorrow</b>");

  const wide = phoneHtml([ride], {
    library: lib,
    onRidePlan: () => undefined,
    narrow: false,
  });
  expect(wide).not.toContain("today-workout");
  expect(wide.split("<b>Today tempo</b>").length - 1).toBe(1);
  expect(wide.split('aria-label="Ride Today tempo"').length - 1).toBe(1);
  expect(wide.split("Move to").length - 1).toBe(1);
});

it("2192-S1 a phone day with a Ride hides its day line and menu", () => {
  const late = {
    ...ride,
    id: "r3",
    name: "Late",
    startedAt: new Date(2030, 0, 10, 18).getTime(),
  };
  const count = (s: string, t: string) => s.split(t).length - 1;
  const out = phoneHtml([ride, outdoor, late]);
  expect(count(out, 'class="calendar-day-name"')).toBe(0);
  expect(count(out, 'aria-label="Menu for ')).toBe(4);
  expect(out).not.toContain(`aria-label="Menu for ${dayLabel("2030-01-08")}"`);
  expect(out).not.toContain(`aria-label="Menu for ${dayLabel("2030-01-10")}"`);
  expect(out).not.toContain(
    `<div class="calendar-day-name">${dayLabel("2030-01-10")}</div>`,
  );
  expect(
    count(out, `<span class="ride-card-when">${dayLabel("2030-01-10")}`),
  ).toBe(0);
  expect(count(out, '<span class="ride-card-when">')).toBe(3);
  expect(count(out, 'aria-label="Actions for Late"')).toBe(1);
  expect(
    count(
      out,
      `<span class="calendar-row__number">12</span></span><details class="day-menu"><summary aria-label="Menu for ${dayLabel("2030-01-12")}">⋯</summary>`,
    ),
  ).toBe(1);
  expect(
    count(out, `aria-label="Plan a Workout on ${dayLabel("2030-01-12")}"`),
  ).toBe(1);
  expect(count(out, ">Import a FIT file</button>")).toBe(4);
  expect(count(out, ">Sync this day</button>")).toBe(4);
  const wide = phoneHtml([ride, outdoor, late], { narrow: false });
  expect(count(wide, 'aria-label="Menu for ')).toBe(7);
  expect(
    count(
      wide,
      `<div class="calendar-day-name">${dayLabel("2030-01-10")}</div>`,
    ),
  ).toBe(1);
  expect(count(wide, 'aria-label="Actions for Late"')).toBe(1);
});

it("2160-S4 the phone Ride card is a button that opens the Ride, beside the menu button", () => {
  const out = phoneHtml([ride]);
  expect(out).toContain(
    '<button type="button" class="card calendar-phone-ride card--select">',
  );
  expect(out).toContain("Actions for Sweet");
});

it("2244-S1 a big-screen Calendar Ride card sets no outline width on any side", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const rule = /\n {2}\.calendar-desk-ride \{([^}]*)\}/.exec(css);
  expect(rule).not.toBeNull();
  expect(rule?.[1]).toMatch(/border-width:\s*0;/);
  expect(rule?.[1]).not.toMatch(/border-top-width/);
});

it("2251-S1 the Calendar Ride card menu is given no Open action, so it starts at Ride today", () => {
  const src = readFileSync(
    new URL("./CalendarView.tsx", import.meta.url),
    "utf8",
  );
  expect(src).toMatch(
    /actions=\{actions\.filter\(\s*\(a\) => a\.key !== "open",?\s*\)\}/,
  );
});

const sweet: RideSummary = {
  ...ride,
  powerGraph: [{ percentOfFtp: 50, zone: 0 }],
};
it("2266-S1 the phone Calendar has no week row and no week arrows", () => {
  const out = phoneHtml([sweet]);
  expect(out).not.toContain("calendar-week-row");
  expect(out).not.toContain("Previous week");
  expect(out).not.toContain("Next week");
  expect(out).toContain('class="calendar-week calendar-week--phone');
  expect(out).toContain('aria-label="Actions for Sweet"');
});

it("2317-S1 a big-screen Calendar Ride card pins its saved dot beside the menu button and keeps the title clear of both", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const dot = /\n {2}\.calendar-desk-ride \.sync-dot \{([^}]*)\}/.exec(css);
  expect(dot).not.toBeNull();
  expect(dot?.[1]).toMatch(/position:\s*absolute;/);
  expect(dot?.[1]).toMatch(/right:\s*calc\(/);
  const title = /\n {2}\.calendar-desk-ride \.ride-card-title \{([^}]*)\}/.exec(
    css,
  );
  expect(title?.[1]).toMatch(/padding-right:\s*0;/);
  expect(title?.[1]).toMatch(/padding-top:\s*calc\(/);
});

it("2323-S1 a computer Calendar Ride's name spans the card's full width below the dot and menu button", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const title = /\n {2}\.calendar-desk-ride \.ride-card-title \{([^}]*)\}/.exec(
    css,
  );
  expect(title?.[1]).toMatch(/padding-right:\s*0;/);
  expect(title?.[1]).toMatch(/padding-top:\s*calc\(/);
  expect(css).toMatch(
    /\n {2}\.calendar-desk-ride \.ride-card-title b \{[^}]*overflow-wrap:\s*break-word;/,
  );
});

it("2323-S2 at 1024px wide the computer Calendar card gives the name room with tighter padding and a smaller name", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const m = /@media \(max-width: 1100px\) \{([\s\S]*?)\n {2}\}\n/.exec(
    css.slice(css.indexOf(".calendar-desk-ride .ride-card-title b")),
  );
  expect(m).not.toBeNull();
  expect(m?.[1]).toMatch(/\.calendar-desk-ride \{\s*padding:/);
  expect(m?.[1]).toMatch(
    /ride-card-title b \{\s*font-size:\s*var\(--text-sm\)/,
  );
});

it("2413-S2 a planned day's Move and Remove sit in the day's ⋯ menu, before Import", () => {
  for (const narrow of [false, true]) {
    const out = renderToStaticMarkup(
      <CalendarView
        waiting={waitingRidesFrom(memoryRideFileStore())}
        commands={rideCommandsFrom(memoryRideFileStore())}
        library={library}
        refreshKey={0}
        startingForm={null}
        onOpenSettings={() => undefined}
        onStartRide={() => undefined}
        narrow={narrow}
        today="2030-01-12"
        initialRides={[ride]}
        onRidePlan={() => undefined}
        accountRange={{
          rides: [ride],
          plans: [
            {
              date: "2030-01-14",
              name: "Easy",
              text: "-1h 60%",
              load: 40,
              createdWith: "Claude",
              planName: "Block",
            },
          ],
        }}
      />,
    );
    const from = out.indexOf('data-date="2030-01-14"');
    const rest = out.slice(from + 1);
    const next = rest.indexOf("data-date=");
    const day = out.slice(from, next < 0 ? undefined : from + 1 + next);
    expect(day.split("<details").length - 1).toBe(1);
    const close = day.indexOf("</details>");
    const menu = day.slice(0, close);
    const after = day.slice(close);
    const at = [
      `<summary aria-label="Menu for ${dayLabel("2030-01-14")}">⋯</summary>`,
      ">Move to another day</button>",
      ">Remove</button>",
      ">Remove rest of plan</button>",
      ">Import a FIT file</button>",
    ].map((s) => menu.indexOf(s));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(after.split("<button").length - 1).toBe(0);
    expect(day).not.toContain('type="date"');
  }
});

it("2419-S2 a planned card after today has no Ride button, today's has one", () => {
  for (const narrow of [false, true]) {
    for (const [date, count] of [
      ["2030-01-14", 0],
      ["2030-01-12", 1],
    ] as const) {
      const out = renderToStaticMarkup(
        <CalendarView
          waiting={waitingRidesFrom(memoryRideFileStore())}
          commands={rideCommandsFrom(memoryRideFileStore())}
          library={library}
          refreshKey={0}
          startingForm={null}
          onOpenSettings={() => undefined}
          onStartRide={() => undefined}
          narrow={narrow}
          today="2030-01-12"
          initialRides={[ride]}
          onRidePlan={() => undefined}
          accountRange={{
            rides: [ride],
            plans: [
              {
                date,
                name: "Easy",
                text: "-1h 60%",
                load: 40,
                createdWith: "Claude",
                planName: "Block",
              },
            ],
          }}
        />,
      );
      expect(out.split('aria-label="Ride Easy"').length - 1).toBe(count);
    }
  }
});

const rowDay = (plan: Partial<PlannedWorkout>, narrow: boolean) => {
  const out = renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={narrow}
      today="2030-01-12"
      initialRides={[ride]}
      onRidePlan={() => undefined}
      accountRange={{
        rides: [ride],
        plans: [
          {
            date: "2030-01-14",
            name: "Easy",
            text: "-1h 60%",
            load: 40,
            ...plan,
          },
        ],
      }}
    />,
  );
  const from = out.indexOf('data-date="2030-01-14"');
  const rest = out.slice(from + 1);
  const next = rest.indexOf("data-date=");
  return { out, day: out.slice(from, next < 0 ? undefined : from + 1 + next) };
};

it("2426-S1 a coming planned day is one row on a phone", () => {
  const at = new Date("2030-01-14T00:00:00Z");
  const short = at.toLocaleDateString(undefined, {
    weekday: "short",
    timeZone: "UTC",
  });
  const full = at.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const { day } = rowDay(
    { text: "-1h 60%", createdWith: "Claude", planName: "Block" },
    true,
  );
  expect(day.split('class="calendar-row"').length - 1).toBe(1);
  const order = [
    `<span class="calendar-row__date" aria-hidden="true"><span class="calendar-row__weekday">${short}</span><span class="calendar-row__number">14</span></span>`,
    '<span class="calendar-row__bar"',
    `<span class="visually-hidden">${full}</span>`,
    "<b>Easy</b>",
    '<span class="calendar-row__facts">1h00m · Load 36 · Endurance</span>',
    `<summary aria-label="Menu for ${dayLabel("2030-01-14")}">⋯</summary>`,
    '<span class="created-with" title="Created with Claude">Created with Claude</span>',
    ">Move to another day</button>",
  ].map((s) => day.indexOf(s));
  expect(order.every((n) => n >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  for (const no of ["card--compact", "calendar-day-head", "calendar-day-name"])
    expect(day).not.toContain(no);
  expect(day.split("Created with Claude").length - 1).toBe(2);
});

it("2426-S2 a plan that does not parse has a plain bar and dashes", () => {
  const { day } = rowDay({ text: "not a workout" }, true);
  expect(day).toContain(
    '<span class="calendar-row__bar calendar-row__bar--plain"></span>',
  );
  expect(day).toContain('<span class="calendar-row__facts">– · Load 40</span>');
  expect(day).not.toContain("created-with");
});

const rule = (css: string, sel: string) =>
  css.split("}").find((r) => r.trim().startsWith(`${sel} {`)) ?? "";

it("2426-S3 the calendar css sets the row rules and a 44px menu button", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const summary = rule(css, ".day-menu > summary");
  expect(summary).toContain("min-width: 44px");
  expect(summary).toContain("min-height: 44px");
  expect(summary).not.toContain("40px");
  expect(rule(css, ".calendar-row")).toContain("display: grid");
  expect(rule(css, ".calendar-row")).toContain(
    "border-top: 1px solid var(--color-track)",
  );
  expect(rule(css, ".calendar-row__bar")).toContain("background: var(--zone)");
  expect(rule(css, ".calendar-row__bar--plain")).toContain(
    "background: var(--color-track)",
  );
  expect(rule(css, ".calendar-row__main")).toContain("min-width: 0");
  expect(rule(css, ".calendar-row__main")).toContain("overflow-wrap: anywhere");
});

it("2426-S4 no row rule floats the menu panel or unclips the week", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const rows = css
    .split("}")
    .filter((r) => r.split("{")[0]?.includes(".calendar-row"));
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) {
    expect(r).not.toContain("position: absolute");
    expect(r).not.toContain("overflow: visible");
  }
});

const dayCut = (out: string, date: string) => {
  const from = out.indexOf(`data-date="${date}"`);
  const next = out.indexOf("data-date=", from + 1);
  return out.slice(from, next === -1 ? undefined : next);
};
const fullOf = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
const shortOf = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short",
    timeZone: "UTC",
  });
const countOf = (s: string, t: string) => s.split(t).length - 1;

it("2434-S1 every phone day has its date column with its Rides beside it", () => {
  const late = {
    ...ride,
    id: "r3",
    name: "Late",
    startedAt: new Date(2030, 0, 10, 18).getTime(),
  };
  const out = phoneHtml([ride, outdoor, late]);
  const day = dayCut(out, "2030-01-10");
  const head = `<div class="calendar-row calendar-row--day"><span class="calendar-row__date" aria-hidden="true"><span class="calendar-row__weekday">${shortOf("2030-01-10")}</span><span class="calendar-row__number">10</span></span><div class="calendar-row__main"><span class="visually-hidden">${fullOf("2030-01-10")}</span>`;
  expect(countOf(day, head)).toBe(1);
  expect(countOf(day, 'class="calendar-row__date')).toBe(1);
  expect(
    countOf(
      day.slice(day.indexOf('class="calendar-row__date')),
      "calendar-phone-ride",
    ),
  ).toBe(2);
  expect(day).not.toContain('aria-label="Menu for ');
  const eighth = dayCut(out, "2030-01-08");
  expect(eighth).toContain(
    `<span class="calendar-row__number">8</span></span><div class="calendar-row__main"><span class="visually-hidden">${fullOf("2030-01-08")}</span>`,
  );
  expect(countOf(eighth, "calendar-phone-ride")).toBe(1);
  expect(out).not.toContain("calendar-day-name");
  expect(out).not.toContain("calendar-day-head");
  const wide = phoneHtml([ride, outdoor, late], { narrow: false });
  expect(wide).not.toContain("calendar-row--day");
  expect(countOf(wide, 'class="calendar-day-name"')).toBe(7);
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const want: Record<string, string[]> = {
    ".calendar-week--phone .calendar-days:has(> :not(.calendar-day-empty))": [
      "background: var(--color-card)",
      "border: 1px solid var(--color-border)",
      "border-radius: var(--radius-md)",
      "margin-inline: var(--space-2)",
    ],
    ".calendar-day:nth-child(1 of :not(.calendar-day-empty)) .calendar-row": [
      "border-top: 0",
    ],
    ".calendar-row--day > .calendar-row__main": ["grid-column: 3"],
  };
  for (const [sel, lines] of Object.entries(want))
    for (const line of lines) expect(rule(css, sel)).toContain(line);
});

it("2434-S2 today's number sits in a filled disc and a not-ridden day keeps its menu first", () => {
  const out = phoneHtml([ride], {
    accountRange: {
      rides: [ride],
      plans: [
        { date: "2030-01-10", name: "Missed", text: "-1h 60%", load: 40 },
      ],
    },
  });
  const today = dayCut(out, "2030-01-12");
  const order = [
    '<div class="calendar-row calendar-row--day calendar-row--today">',
    `<details class="day-menu"><summary aria-label="Menu for ${dayLabel("2030-01-12")}">⋯</summary>`,
    `<span class="visually-hidden">${fullOf("2030-01-12")}, today</span>`,
  ].map((t) => today.indexOf(t));
  expect(order[0]).toBeGreaterThanOrEqual(0);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(countOf(out, "calendar-row--today")).toBe(1);
  const missed = dayCut(out, "2030-01-10");
  const at = [
    '<span class="calendar-row__number">10</span>',
    `aria-label="Menu for ${dayLabel("2030-01-10")}"`,
    `<span class="visually-hidden">${fullOf("2030-01-10")}</span>`,
    "<b>Missed</b>",
    "Not ridden",
  ].map((t) => missed.indexOf(t));
  expect(at.every((i) => i >= 0)).toBe(true);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  expect(rule(css, ".calendar-row--today")).toContain(
    "background: var(--color-highlight)",
  );
});

it("2434-S3 a past week has a short heading line and this week's stays", () => {
  const out = phoneHtml([
    { ...ride, startedAt: new Date(2029, 11, 27, 8).getTime() },
  ]);
  expect(out).toContain(
    `<p class="calendar-week-line"><b>${comingWeekLabel("2029-12-24", "2029-12-30", "2030-01-12")}</b><span class="calendar-week-line__figures">1h00m · – · Load 50</span></p>`,
  );
  expect(out).toContain(
    `<p class="calendar-week-line"><b>${comingWeekLabel("2030-01-07", "2030-01-13", "2030-01-12")}</b>`,
  );
  expect(phoneHtml([ride], { narrow: false })).toContain(
    `<header class="calendar-week-total"><b>${weekRangeLabel("2030-01-07", "2030-01-13")}</b>`,
  );
});

it("2458-S1 on the phone today is a tinted row, ridden or not, and the computer is unchanged", () => {
  const t = (o: string) => {
    const day = dayCut(o, "2030-01-12");
    expect(countOf(o, "calendar-row--today")).toBe(1);
    return day;
  };
  const a = phoneHtml([ride]);
  expect(t(a)).toContain(
    `<div class="calendar-row calendar-row--day calendar-row--today"><span class="calendar-row__date" aria-hidden="true"><span class="calendar-row__weekday">${shortOf("2030-01-12")}</span><span class="calendar-row__number">12</span></span>`,
  );
  expect(dayCut(a, "2030-01-12")).toContain(
    `<span class="visually-hidden">${fullOf("2030-01-12")}, today</span>`,
  );
  expect(a).not.toContain("calendar-row__date--today");
  const b = phoneHtml([
    ride,
    {
      ...ride,
      id: "t1",
      name: "Dawn",
      startedAt: new Date(2030, 0, 12, 7, 12).getTime(),
    },
  ]);
  expect(t(b)).toContain(
    '<div class="calendar-row calendar-row--day calendar-row--today">',
  );
  const wide = phoneHtml([ride], { narrow: false });
  expect(wide).not.toContain("calendar-row--today");
  expect(countOf(wide, "calendar-day--today")).toBe(1);
});

it("2458-S2 the css tints today's row and clears the card inside it", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  expect(rule(css, ".calendar-row--today")).toContain(
    "background: var(--color-highlight)",
  );
  expect(rule(css, ".calendar-row--today .calendar-phone-ride")).toContain(
    "background: transparent",
  );
  expect(css).not.toContain("calendar-row__date--today");
});

it("2458-S3 a phone card shows only its time, with the state words after it", () => {
  const out = phoneHtml([ride, outdoor], { syncStates: refused });
  const at = (h: number, day: number) =>
    new Date(2030, 0, day, h).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  expect(out).toContain(
    `<button type="button" class="card calendar-phone-ride card--select"><span class="ride-card-when">${at(8, 8)}</span><span class="ride-card-title"><b>Sweet</b></span>`,
  );
  expect(out).toContain(
    `<span class="ride-card-when">${at(9, 10)} · Refused: Bad Ride.</span>`,
  );
  expect(out).not.toContain(
    `<span class="ride-card-when">${dayLabel("2030-01-08")}`,
  );
  expect(out).not.toContain(
    `<span class="ride-card-when">${dayLabel("2030-01-10")}`,
  );
});

it("2460-S1 a computer's coming planned day has a zone bar and Created with in its menu", () => {
  const { day } = rowDay({ text: "-1h 60%", createdWith: "Claude" }, false);
  const order = [
    `<summary aria-label="Menu for ${dayLabel("2030-01-14")}">⋯</summary>`,
    '<span class="created-with" title="Created with Claude">Created with Claude</span>',
    ">Move to another day</button>",
    "</details>",
    '<div class="card card--compact"><span class="plan-zone-bar" data-zone="Z2"></span><b>Easy</b><span>1h00m · Load 36 · Endurance</span></div>',
  ].map((x) => day.indexOf(x));
  expect(order.every((n) => n >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(day.split("Created with Claude").length - 1).toBe(2);
  expect(day.lastIndexOf("Created with Claude")).toBeLessThan(
    day.indexOf("</details>"),
  );
  expect(day).not.toContain("calendar-row");
  const plain = rowDay({ text: "not a workout" }, false).day;
  expect(plain).toContain(
    '<div class="card card--compact"><span class="plan-zone-bar plan-zone-bar--plain"></span><b>Easy</b><span>– · Load 40</span></div>',
  );
  expect(plain).not.toContain("created-with");
});

it("2460-S3 the calendar css colours the plan zone bar", () => {
  const css = readFileSync(
    new URL("./calendar.css", import.meta.url),
    "utf8",
  ).replace(/\s/g, "");
  for (const id of ["Z1", "Z2", "Z3", "SS", "Z4", "Z5", "Z6", "Z7"])
    expect(css).toContain(
      `.plan-zone-bar[data-zone="${id}"],.calendar-row[data-zone="${id}"]{`,
    );
  const body = (sel: string) => {
    const at = css.indexOf(sel);
    return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
  };
  expect(body(".plan-zone-bar{")).toContain("background:var(--zone);");
  expect(body(".plan-zone-bar{")).toContain(
    "box-shadow:inset0001pxvar(--zone-edge,transparent);",
  );
  expect(body(".plan-zone-bar--plain{")).toContain(
    "background:var(--color-track);",
  );
});

const todayPlanOpts = (text = "-1h 60%") => ({
  onRidePlan: () => undefined,
  accountRange: {
    rides: [ride],
    plans: [
      {
        date: "2030-01-12",
        name: "Easy",
        text,
        load: 40,
        createdWith: "Claude",
        planName: "Block",
      },
    ],
  },
});

it("2473-S1 today's plan is one row with its chart, Ride button and one menu", () => {
  const out = phoneHtml([ride], todayPlanOpts());
  const day = dayCut(out, "2030-01-12");
  const parts = [
    `<div class="calendar-row calendar-row--today calendar-row--plan-today" data-zone="Z2"><span class="calendar-row__date" aria-hidden="true"><span class="calendar-row__weekday">${shortOf("2030-01-12")}</span><span class="calendar-row__number">12</span></span><span class="calendar-row__bar"></span><span class="calendar-row__main"><span class="visually-hidden">${fullOf("2030-01-12")}, today</span><b>Easy</b><span class="calendar-row__facts">1h00m · Load 36 · Endurance</span><svg viewBox="0 0 100 24" preserveAspectRatio="none" class="calendar-graph" role="img" aria-label="Power over the Workout, coloured by Zone">`,
    `</svg><button aria-label="Ride Easy" type="button" class="btn btn--primary calendar-row__ride">Ride</button></span><details class="day-menu"><summary aria-label="Menu for ${dayLabel("2030-01-12")}">⋯</summary><div class="day-menu__panel"><span class="created-with" title="Created with Claude">Created with Claude</span><button type="button" class="btn btn--compact">Move to another day</button><button type="button" class="btn btn--compact">Remove</button><button type="button" class="btn btn--compact">Remove rest of plan</button><button type="button" class="btn btn--compact">Import a FIT file</button><button type="button" class="btn btn--compact">Sync this day</button>`,
  ];
  let at = 0;
  for (const p of parts) {
    const i = day.indexOf(p, at);
    expect(i).toBeGreaterThanOrEqual(0);
    at = i;
  }
  expect(countOf(day, "<rect ")).toBe(48);
  expect(countOf(day, 'fill="var(--color-zone-2)"')).toBe(48);
  expect(countOf(day, "<details")).toBe(1);
  expect(out).not.toContain("today-workout");
  expect(countOf(out, 'aria-label="Ride Easy"')).toBe(1);
  const a = out.indexOf('class="calendar-weeks__anchor"');
  const w = out.indexOf('data-week-start="2030-01-07"');
  const d = out.indexOf('data-date="2030-01-12"');
  expect(a).toBeGreaterThanOrEqual(0);
  expect(a).toBeLessThan(w);
  expect(w).toBeLessThan(d);
  expect(countOf(out.slice(a, d), "data-week-start=")).toBe(1);
});

it("2473-S2 an unparsed plan, no Ride handler, a ridden day and the computer", () => {
  const a = dayCut(
    phoneHtml([ride], todayPlanOpts("not a workout")),
    "2030-01-12",
  );
  expect(a).toContain(
    '<div class="calendar-row calendar-row--today calendar-row--plan-today"><span class="calendar-row__date"',
  );
  expect(a).toContain(
    '<span class="calendar-row__bar calendar-row__bar--plain"></span>',
  );
  expect(a).toContain(
    '<span class="calendar-row__facts">– · Load 40</span><button aria-label="Ride Easy" type="button" class="btn btn--primary calendar-row__ride">Ride</button></span>',
  );
  expect(a).not.toContain("calendar-graph");
  const opts = todayPlanOpts();
  const { onRidePlan: _o, ...noRide } = opts;
  const b = dayCut(phoneHtml([ride], noRide), "2030-01-12");
  expect(b).toContain("calendar-row--plan-today");
  expect(b).toContain('</svg></span><details class="day-menu">');
  expect(b).not.toContain("calendar-row__ride");
  const dawn = {
    ...ride,
    id: "t1",
    name: "Dawn",
    startedAt: new Date(2030, 0, 12, 7, 12).getTime(),
  };
  const c = phoneHtml([ride, dawn], {
    ...opts,
    accountRange: { ...opts.accountRange, rides: [ride, dawn] },
  });
  const cd = dayCut(c, "2030-01-12");
  expect(cd).toContain(
    '<div class="calendar-row calendar-row--day calendar-row--today">',
  );
  expect(cd).toContain("<b>Dawn</b>");
  for (const n of [
    "calendar-row--plan-today",
    'aria-label="Ride Easy"',
    "today-workout",
  ])
    expect(c).not.toContain(n);
  const wide = phoneHtml([ride], { ...opts, narrow: false });
  expect(wide).not.toContain("calendar-row");
  expect(wide).not.toContain("calendar-graph");
  expect(countOf(wide, 'aria-label="Ride Easy"')).toBe(1);
});

it("2473-S3 the css aligns today's plan row and sizes its Ride button", () => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  expect(rule(css, ".calendar-row--plan-today")).toContain(
    "align-items: start",
  );
  expect(rule(css, ".calendar-row--plan-today > .day-menu")).toContain(
    "align-self: start",
  );
  expect(
    css.indexOf(".calendar-row--plan-today > .day-menu {"),
  ).toBeGreaterThan(css.indexOf(".calendar-row .day-menu {"));
  expect(rule(css, ".calendar-row__ride")).toContain("width: 100%");
  expect(rule(css, ".calendar-row__ride")).toContain("min-height: 44px");
});

it("2473-S4 What's new starts with the today in its row item", async () => {
  const { WHATS_NEW } = await import("./whatsNew.js");
  expect(WHATS_NEW[1]).toEqual({
    id: "today-in-its-row",
    date: "2027-01-02",
    kind: "feature",
    title: "Today's Workout in today's row",
    text: "On a phone, today's Workout sits in today's row, ready to ride.",
  });
});

const SVG_HEAD =
  '<svg viewBox="0 0 100 24" preserveAspectRatio="none" class="calendar-graph" role="img" aria-label="Power over the Ride, coloured by Zone">';
const four = [
  { seconds: 10, fromPercent: 40, toPercent: 67 },
  { seconds: 5, fromPercent: 95, toPercent: 95 },
  { seconds: 5, fromPercent: 50, toPercent: 50 },
  { seconds: 5, fromPercent: 62, toPercent: 62 },
];

it("2485-S2 a Ride with blocks is drawn as straight-edged Zone polygons", () => {
  const it = {
    ...ride,
    powerGraph: [{ percentOfFtp: 50, zone: 0 }],
    blocks: four,
  };
  const want = `${SVG_HEAD}<polygon points="0,24 0,14.4 23.7,10.56 23.7,24" fill="var(--color-zone-1)"></polygon><polygon points="23.7,24 23.7,10.56 40,7.92 40,24" fill="var(--color-zone-2)"></polygon><polygon points="40,24 40,1.2 60,1.2 60,24" fill="var(--color-zone-4)"></polygon><polygon points="60,24 60,12 80,12 80,24" fill="var(--color-zone-1)"></polygon><polygon points="80,24 80,9.12 100,9.12 100,24" fill="var(--color-zone-2)"></polygon></svg>`;
  for (const out of [phoneHtml([it]), phoneHtml([it], { narrow: false })]) {
    expect(out).toContain(want);
    expect(out.split('class="calendar-graph"')).toHaveLength(2);
    expect(out).not.toContain("<rect ");
  }
  const rich = {
    ...it,
    blocks: [
      { seconds: 60, fromPercent: 60, toPercent: 60 },
      { seconds: 60, fromPercent: 70, toPercent: 70 },
      { seconds: 120, fromPercent: 70, toPercent: 100 },
      { seconds: 60, fromPercent: 125, toPercent: 125 },
      { seconds: 60, fromPercent: 80, toPercent: 50 },
    ],
  };
  expect(phoneHtml([rich], { narrow: false })).toContain(
    `${SVG_HEAD}<polygon points="0,24 0,12.48 16.67,12.48 16.67,10.56 33.33,10.56 40,9.41 40,24" fill="var(--color-zone-2)"></polygon><polygon points="40,24 40,9.41 56.67,6.53 56.67,24" fill="var(--color-zone-3)"></polygon><polygon points="56.67,24 56.67,6.53 66.67,4.8 66.67,24" fill="var(--color-zone-4)"></polygon><polygon points="66.67,24 66.67,0 83.33,0 83.33,24" fill="var(--color-zone-6)"></polygon><polygon points="83.33,24 83.33,8.64 85.56,9.41 85.56,24" fill="var(--color-zone-3)"></polygon><polygon points="85.56,24 85.56,9.41 96.67,13.25 96.67,24" fill="var(--color-zone-2)"></polygon><polygon points="96.67,24 96.67,13.25 100,14.4 100,24" fill="var(--color-zone-1)"></polygon></svg>`,
  );
  const empty = { ...it, blocks: [] };
  for (const narrow of [true, false]) {
    const out = phoneHtml([empty], { narrow });
    expect(out).toContain(
      `${SVG_HEAD}<rect x="0" y="12" width="100.05" height="12" fill="var(--color-zone-1)"></rect></svg>`,
    );
    expect(out).not.toContain("<polygon");
  }
  const out = phoneHtml(
    [
      {
        ...it,
        outdoor: true,
        routeShape: [
          [0, 0, 1],
          [1, 1, 1],
        ],
      },
    ],
    { narrow: false },
  );
  expect(out).toContain('class="calendar-route"');
  expect(out).not.toContain("calendar-graph");
});
