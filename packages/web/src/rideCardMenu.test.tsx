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
import { dayLabel } from "./format.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
await library.setFtp(200);
const css = readFileSync(new URL("./rideMenu.css", import.meta.url), "utf8");
const block = (selector: string) =>
  css.match(
    new RegExp(`${selector.replace(/[.[\]>]/g, "\\$&")}\\s*\\{([^}]*)\\}`),
  )?.[1] ?? "";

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

for (const narrow of [true, false]) {
  it(`1007-S1 chart and figures sit below the title row in the card's full width (${narrow ? "390" : "1280"}px)`, () => {
    const out = html(narrow);
    const card = out.slice(out.indexOf("ride-card-title"));
    const title = card.indexOf("</span>");
    expect(card.indexOf("<dl", title)).toBeGreaterThan(title);
    expect(card).toContain("card__facts");
    expect(block(".ride-menu-button")).toContain("position: absolute");
  });
}

it("1007-S2 the menu button is a borderless icon of at most 28px, with a 44px touch area, labelled with the Ride name", () => {
  const out = html(false);
  expect(out).toContain('aria-label="Actions for Sweet"');
  const b = block(".ride-menu-button");
  expect(b).toContain("width: 28px");
  expect(b).toContain("height: 28px");
  expect(b).toContain("border: 0");
  expect(css).toMatch(/pointer: coarse[\s\S]*inset: -8px/);
});

it("1007-S3 the menu is a fixed, viewport-clamped portal of plain icon rows with Delete… last after a divider, in red", () => {
  const src = readFileSync(new URL("./RideMenu.tsx", import.meta.url), "utf8");
  expect(src).toContain("createPortal(");
  expect(src).toContain("window.innerWidth");
  expect(block(".ride-menu")).toContain("position: fixed");
  expect(block(".ride-menu")).toContain("max-width: calc(100vw - 16px)");
  const apart = block(".ride-menu > .ride-menu__apart");
  expect(apart).toContain("border-top: 1px solid");
  expect(apart).toContain("--color-danger");
  for (const key of ["open", "download", "upload", "strava", "delete"])
    expect(src).toMatch(new RegExp(`${key}: "`));
});

it("1007-S4 the Load source is a short one-line tag beside Load", () => {
  const out = html(false);
  expect(out).toMatch(/<span class="ride-load-tag">[^<]{1,12}<\/span>/);
  expect(block(".ride-load-tag")).toContain("white-space: nowrap");
});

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
  expect(wide).toContain('class="card card--compact card--select"');
  expect(wide).toContain("<dt>Avg HR</dt>");
  expect(wide).toContain("ride-load-tag");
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
    'data-sync-dot="red"',
    '<svg viewBox="0 0 100 24" preserveAspectRatio="none" class="calendar-graph"',
    'fill="#388b42"',
    '<dl class="card__facts ride-card-numbers"><div><dt>Distance</dt><dd>42.2 km</dd></div><div><dt>Time</dt><dd>1h30m</dd></div><div><dt>Load</dt><dd>80</dd></div></dl>',
  ].map((t) => hillsCard.indexOf(t));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((x, y) => x - y)).toEqual(order);
  expect(hillsCard).not.toContain("Outdoor");
});
