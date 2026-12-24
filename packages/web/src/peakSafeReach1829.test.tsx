import {
  type FitnessDay,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
  type SeasonPlan,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const ride: RideSummary = {
  id: "a",
  name: "Ride a",
  startedAt: new Date(2026, 11, 8, 18).getTime(),
  durationSeconds: 3600,
  load: 90,
  plannedLoad: null,
  loadSource: "power",
  outdoor: false,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};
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
const html = (
  seasonPlan: SeasonPlan,
  extra: {
    onPeakOfferDecline?: () => Promise<void>;
    peakOfferDeclined?: boolean;
    library?: Library;
  } = {},
) =>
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
      today="2026-12-08"
      accountRange={{
        rides: [ride],
        plans: [{ date: "2026-12-16", name: "Later Plan", text: "", load: 80 }],
      }}
      accountFitness={{ days: answer }}
      seasonPlan={seasonPlan}
      {...extra}
    />,
  );
const peak = (targetFitness: number): SeasonPlan => ({
  holdFitness: null,
  goals: [
    { kind: "peak", name: "Summer peak", date: "2027-01-03", targetFitness },
  ],
});

it("1829-S2 a target above the safe reach says the most that can be reached safely", () => {
  expect(html(peak(80))).toContain(
    '<p class="calendar-peak-reach">Behind for Summer peak: your Planned Workouts reach Fitness 31.5 of 80 by Sun, Jan 3; at most 71.2 can be reached safely.</p>',
  );
  expect(html(peak(60))).toContain("by Sun, Jan 3.</p>");
});

const decline = { onPeakOfferDecline: async () => undefined };
const notNow =
  '<p class="calendar-peak-reach">Behind for Summer peak: your Planned Workouts reach Fitness 31.5 of 60 by Sun, Jan 3. <button type="button" class="btn btn--compact">Not now</button></p>';
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});
afterEach(() => store.clear());

it("1831-S1 the shortfall line offers Not now, and a declined offer hides it", () => {
  expect(html(peak(60), decline)).toContain(notNow);
  expect(html(peak(60), { ...decline, peakOfferDeclined: true })).not.toContain(
    "calendar-peak-reach",
  );
});

it("1831-S2 with an FTP target active the line says it fills the days", () => {
  localStorage.setItem(
    "turbo.ftpGoal",
    JSON.stringify({ targetFtp: 300, weeks: 8, outline: [] }),
  );
  const h = html(peak(60), decline);
  expect(h).toContain(
    '<p class="calendar-peak-reach">Behind for Summer peak: your Planned Workouts reach Fitness 31.5 of 60 by Sun, Jan 3. Your FTP target fills the coming days.</p>',
  );
  expect(h).not.toContain("Not now");
});

it("1832-S2 the shortfall line offers Plan the rides before Not now only with an FTP", async () => {
  const ftpLibrary = await Library.open(memoryLibraryStore(), () => "id");
  await ftpLibrary.setFtp(250);
  expect(html(peak(60), { ...decline, library: ftpLibrary })).toContain(
    '<p class="calendar-peak-reach">Behind for Summer peak: your Planned Workouts reach Fitness 31.5 of 60 by Sun, Jan 3. <button aria-busy="false" type="button" class="btn btn--compact">Plan the rides</button> <button type="button" class="btn btn--compact">Not now</button></p>',
  );
  expect(html(peak(60), decline)).not.toContain("Plan the rides");
});
