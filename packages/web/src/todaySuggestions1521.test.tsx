import {
  type FitnessDay,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const today = "2030-01-16";
const WORKOUTS: [string, string][] = [
  ["Steady 90", "-90m 70%"],
  ["Steady 100", "-100m 70%"],
  ["Steady 110", "-110m 70%"],
  ["Spin", "-40m 55%"],
];
const ride = (offset: number, id = `r${offset}`): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id,
  name: "Ride",
  startedAt: new Date(2030, 0, 16 + offset, 8).getTime(),
  durationSeconds: 3600,
  load: 80,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const past = Array.from({ length: 28 }, (_, i) => ride(-(i + 1)));

const steadyForm = { fitness: 80, fatigue: 80, asOf: "2029-12-18" };

const openLibrary = async (ftp: number | null) => {
  const library = await Library.open(memoryLibraryStore(), () =>
    Math.random().toString(),
  );
  if (ftp !== null) await library.setFtp(ftp);
  for (const [name, text] of WORKOUTS) await library.create(name, text);
  return library;
};

const calendar = (
  library: Library,
  rides: RideSummary[],
  onRidePlan: (p: { name: string; text: string }) => void = () => undefined,
  accountFitness?: { days: FitnessDay[] | undefined },
) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={steadyForm}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      onRidePlan={onRidePlan}
      narrow={false}
      today={today}
      initialRides={rides}
      accountFitness={accountFitness}
    />,
  );

describe("1521 no suggestion was ridden in the last 3 days", () => {
  it("1521-S2 a Workout ridden 2 days ago is not a card", async () => {
    const library = await openLibrary(250);
    const rides = past.map((r) =>
      r.id === "r-2" ? { ...r, name: "Steady 90" } : r,
    );
    const html = calendar(library, rides);
    const from = html.indexOf("Suggested for today");
    const block = html.slice(from, html.indexOf("</section>", from));
    const names = [...block.matchAll(/<b>([^<]*)<\/b>/g)].map((m) => m[1]);
    expect(names).toEqual(["Steady 100", "Steady 110", "Spin"]);
  });
});
