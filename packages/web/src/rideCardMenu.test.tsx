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
