import { readFileSync } from "node:fs";
import { join } from "node:path";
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
const css = readFileSync(join(import.meta.dirname, "calendar.css"), "utf8");
const ride: RideSummary = {
  outdoor: false,
  loadSource: "power",
  id: "r1",
  name: "Morning",
  startedAt: new Date(2026, 10, 9, 8).getTime(),
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};
const markup = renderToStaticMarkup(
  <CalendarView
    waiting={waitingRidesFrom(memoryRideFileStore())}
    commands={rideCommandsFrom(memoryRideFileStore())}
    library={library}
    refreshKey={0}
    startingForm={null}
    onOpenSettings={() => undefined}
    onStartRide={() => undefined}
    narrow={false}
    today="2026-11-09"
    initialRides={[ride]}
  />,
);

it("1033-S1 the day menu button shows only ⋯ and the browser marker is hidden", () => {
  expect(markup).toContain("⋯</summary>");
  expect(css).toMatch(/\.day-menu\s*>\s*summary\s*\{[^}]*list-style:\s*none/);
  expect(css).toMatch(
    /\.day-menu\s*>\s*summary::-webkit-details-marker\s*\{[^}]*display:\s*none/,
  );
});

it("1033-S2 the ⋯ button is in the same row as the date, after it", () => {
  const row = markup.match(
    /<div class="calendar-day-head">(.*?)<\/summary>/,
  )?.[1];
  expect(row).toBeDefined();
  const nameAt = row?.indexOf('class="calendar-day-name"') ?? -1;
  const menuAt = row?.indexOf('<details class="day-menu"') ?? -1;
  expect(nameAt).toBeGreaterThanOrEqual(0);
  expect(menuAt).toBeGreaterThan(nameAt);
  expect(css).toMatch(/\.calendar-day-head\s*\{[^}]*display:\s*flex/);
});

it("1923-S1 only a day up to today offers Sync this day beside Import a FIT file", () => {
  const parts = markup.split('<details class="day-menu"').slice(1);
  const of = (iso: string) =>
    parts.find((p) => p.includes(`aria-label="Menu for ${dayLabel(iso)}"`));
  const today = of("2026-11-09");
  expect(today).toMatch(/<button[^>]*>Sync this day<\/button>/);
  expect(today).toMatch(/<button[^>]*>Import a FIT file<\/button>/);
  const future = of("2026-11-10");
  expect(future).toBeDefined();
  expect(future).not.toContain("Sync this day");
});

it("2165-S1 the More actions button is 46px square with no min-height", () => {
  const rule = /\.calendar-menu__summary\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  expect(rule).toMatch(/\bwidth:\s*46px/);
  expect(rule).toMatch(/\bheight:\s*46px/);
  expect(rule).not.toMatch(/min-height/);
});
