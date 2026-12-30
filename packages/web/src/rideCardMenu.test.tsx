import { readFileSync } from "node:fs";
import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { dayLabel, weekRangeLabel } from "./format.js";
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
  const when = `${dayLabel("2030-01-08")} · ${new Date(2030, 0, 8, 8).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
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
    'fill="#388b42"',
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
  '<section class="plan-calendar" aria-label="Plan ahead" hidden="">';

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
    `<p class="calendar-week-line"><b>${weekRangeLabel("2030-01-07", "2030-01-13")}</b><span>2h30m</span><span>42.2 km</span><span>Load 130</span></p>`,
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
    `<span class="ride-card-when">${dayLabel("2030-01-10")} · ${time} · Refused: Bad Ride.</span>`,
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
  const open = `<section aria-label="Today&#x27;s workout" class="card today-workout">`;
  expect(out.split(open).length - 1).toBe(1);
  const at = out.indexOf(open);
  expect(at).toBeGreaterThan(-1);
  expect(at).toBeLessThan(
    out.indexOf('class="calendar-week calendar-week--phone"'),
  );
  const section = out.slice(at, out.indexOf("</section>", at));
  const order = [
    '<b class="today-workout__name">Today tempo</b>',
    '<span class="today-workout__facts">20m · Load ',
    'aria-label="Workout graph"',
    '<button aria-label="Ride Today tempo" type="button" class="btn btn--primary today-workout__ride">Ride</button>',
    '<div class="today-workout__more"><label class="plan-move">Move to<input type="date" min="2030-01-12" value="2030-01-12"/></label><button type="button" class="btn btn--compact">Remove</button></div>',
  ].map((t) => section.indexOf(t));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((x, y) => x - y)).toEqual(order);
  expect(out).not.toContain("<b>Today tempo</b>");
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
  expect(count(out, 'class="calendar-day-name"')).toBe(4);
  expect(count(out, 'aria-label="Menu for ')).toBe(4);
  expect(out).not.toContain(`aria-label="Menu for ${dayLabel("2030-01-08")}"`);
  expect(out).not.toContain(`aria-label="Menu for ${dayLabel("2030-01-10")}"`);
  expect(out).not.toContain(
    `<div class="calendar-day-name">${dayLabel("2030-01-10")}</div>`,
  );
  expect(
    count(out, `<span class="ride-card-when">${dayLabel("2030-01-10")} · `),
  ).toBe(2);
  expect(count(out, 'aria-label="Actions for Late"')).toBe(1);
  expect(
    count(
      out,
      `<div class="calendar-day-head"><div class="calendar-day-name">${dayLabel("2030-01-12")}</div><details class="day-menu"><summary aria-label="Menu for ${dayLabel("2030-01-12")}">⋯</summary>`,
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
const itemOf = (out: string, date: string) => {
  const row = out.slice(out.indexOf('<ol class="calendar-week-row"'));
  const items = row
    .slice(0, row.indexOf("</ol>"))
    .split('<li class="calendar-week-row-day')
    .slice(1);
  return items.find((i) => i.includes(`>${dayLabel(date)}`)) ?? "";
};

it("2252-S1 the phone Calendar starts with a row of this week's seven days", () => {
  const short: RideSummary = {
    ...ride,
    id: "r2",
    name: "Short",
    startedAt: new Date(2030, 0, 10, 8).getTime(),
    durationSeconds: 600,
    powerGraph: [],
  };
  const out = phoneHtml([sweet, short]);
  const open = '<ol class="calendar-week-row" aria-label="This week">';
  expect(out.split(open).length).toBe(2);
  expect(out.indexOf(open)).toBeLessThan(
    out.indexOf('class="calendar-week calendar-week--phone"'),
  );
  const row = out.slice(
    out.indexOf(open),
    out.indexOf("</ol>", out.indexOf(open)),
  );
  const items = row.split('<li class="calendar-week-row-day').slice(1);
  expect(items).toHaveLength(7);
  expect(
    items.map((i) =>
      /<b aria-hidden="true">(.)<\/b><span aria-hidden="true">(\d+)</
        .exec(i)
        ?.slice(1)
        .join(""),
    ),
  ).toEqual(["M7", "T8", "W9", "T10", "F11", "S12", "S13"]);
  expect(row.split("calendar-week-row-day--today")).toHaveLength(2);
  expect(items[5]).toContain('calendar-week-row-day--today"');
  expect(items[5]).toContain('aria-current="date"');
  expect(items[1]).toContain(
    `<span class="visually-hidden">${dayLabel("2030-01-08")}, Ride, mostly Active recovery</span>`,
  );
  expect(items[1]).toContain('class="calendar-week-row-dot"');
  expect(items[1]).toContain('fill="#3d8685"');
  expect(items[3]).toContain(`${dayLabel("2030-01-10")}, Ride</span>`);
  expect(items[3]).toContain(
    'class="calendar-week-row-dot calendar-week-row-dot--plain"',
  );
  expect(items[3]).toContain('fill="currentColor"');
  expect(
    row.split("calendar-week-row-dot ").length +
      row.split('calendar-week-row-dot"').length,
  ).toBe(4);
  expect(row).not.toContain("<a ");
});

it("2252-S2 the day's dot follows its longest Ride, and the big screen has no row", () => {
  const hard: RideSummary = {
    ...ride,
    id: "r3",
    name: "Hard",
    startedAt: new Date(2030, 0, 8, 18).getTime(),
    durationSeconds: 1800,
    powerGraph: [{ percentOfFtp: 110, zone: 4 }],
  };
  const out = phoneHtml([sweet, hard]);
  const tue = itemOf(out, "2030-01-08");
  expect(tue.split("calendar-week-row-dot").length).toBe(2);
  expect(tue).toContain('fill="#3d8685"');
  expect(tue).toContain(", Ride, mostly Active recovery");
  expect(html(false)).not.toContain("calendar-week-row");
});

it("2255-S1 each week row day up to today is one button that goes to its day", () => {
  const out = phoneHtml([sweet]);
  const open = '<ol class="calendar-week-row" aria-label="This week">';
  const row = out.slice(
    out.indexOf(open),
    out.indexOf("</ol>", out.indexOf(open)),
  );
  const items = row.split('<li class="calendar-week-row-day').slice(1);
  const btn = '<button type="button" class="btn calendar-week-row-go">';
  for (const i of items.slice(0, 6)) {
    expect(i.split("<button")).toHaveLength(2);
    expect(i).toContain(btn);
  }
  const tue = items[1] ?? "";
  expect(tue.slice(tue.indexOf(btn))).toContain(
    `<span class="visually-hidden">${dayLabel("2030-01-08")}, Ride, mostly Active recovery</span><b aria-hidden="true">T</b><span aria-hidden="true">8</span><svg`,
  );
  expect(items[6]).not.toContain("<button");
  expect(out).toContain('<div class="calendar-day" data-date="2030-01-08">');
});
