import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { FitnessBody } from "./FitnessView.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const fit = await import("./accountFitness.js").catch(() => undefined);
const cal = await import("./calendarRange.js").catch(() => undefined);
const library = await Library.open(memoryLibraryStore(), () => "id");

const days = Array.from({ length: 8 }, (_, i) => ({
  date: `2026-11-${String(23 + i).padStart(2, "0")}`,
  load: 10,
  fitness: 31.5 + i,
  fatigue: 40 + i,
  form: -8.5,
}));
const answer: typeof fetch = async () => new Response(JSON.stringify({ days }));

it("1093-S1 the Fitness screen shows the account's days, so two devices with different Ride Files agree", async () => {
  const got = await fit?.fetchAccountFitness(answer, "t");
  expect(got).toHaveLength(8);
  const view = () =>
    renderToStaticMarkup(
      <FitnessBody series={got ?? null} error={null} onStartRide={() => {}} />,
    );
  expect(view()).toContain("38.5");
  expect(view()).toBe(view());
});

it("1093-S2 the Calendar header for 30 Nov – 6 Dec shows the account's time, distance, Load, Planned Load and Ridden Load", async () => {
  const fetched: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        weeks: [
          {
            weekStart: "2026-11-30",
            rideCount: 1,
            durationSeconds: 5400,
            distanceMeters: 33000,
            load: 77,
            plannedLoad: 120,
            riddenLoad: 77,
          },
        ],
        rides: [],
        plans: [],
      }),
    );
  const range = await cal?.fetchCalendarRange(
    fetched,
    "t",
    "2026-11-30",
    "2026-12-06",
    0,
  );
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
      today="2026-12-02"
      accountRange={
        range && {
          ...range,
          rides: [
            {
              id: "a",
              name: "A",
              startedAt: new Date(2026, 11, 1, 18).getTime(),
              durationSeconds: 60,
              load: 1,
              plannedLoad: null,
              loadSource: "power",
              outdoor: false,
              averagePower: null,
              averageHeartRate: null,
              distanceMeters: null,
              powerGraph: [],
            },
          ],
        }
      }
    />,
  );
  expect(html).toContain("Load 77");
  expect(html).toContain("Planned Load 120");
  expect(html).toContain("Ridden Load 77");
  expect(html).toContain("1h30m");
});
