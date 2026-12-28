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
