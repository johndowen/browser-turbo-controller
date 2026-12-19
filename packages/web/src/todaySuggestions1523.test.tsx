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
  ["Steady 100", "-100m 70%"],
  ["Threshold 40", "-30m 65%\n-40m 100%"],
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

describe("1523 no suggestion repeats the main zone of a recent hard Ride", () => {
  it("1523-S2 a Threshold Workout is not a card after a hard Ride 2 days ago", async () => {
    const library = await openLibrary(250);
    const rides = past.map((r) =>
      r.id === "r-2"
        ? {
            ...r,
            powerGraph: Array.from({ length: 48 }, () => ({
              percentOfFtp: 100,
              zone: 3,
            })),
          }
        : r,
    );
    const html = calendar(library, rides);
    const from = html.indexOf("Suggested for today");
    const block = html.slice(from, html.indexOf("</section>", from));
    const names = [...block.matchAll(/<b>([^<]*)<\/b>/g)].map((m) => m[1]);
    expect(names).toEqual(["Steady 100", "Spin"]);
  });
});
