import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const cal = await import("./calendarRange.js").catch(() => undefined);
const library = await Library.open(memoryLibraryStore(), () => "id");

it("1049-S1 the Calendar header shows Load 120 with Planned Load 80, Ridden Load 40 and the account's Projected values", async () => {
  const fetched: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        weeks: [
          {
            weekStart: "2026-12-07",
            rideCount: 1,
            durationSeconds: 3600,
            distanceMeters: 0,
            load: 120,
            plannedLoad: 80,
            riddenLoad: 40,
            projected: { fitness: 51.2, fatigue: 48.3, form: 2.9 },
          },
        ],
        rides: [],
        plans: [],
      }),
    );
  const range = await cal?.fetchCalendarRange(
    fetched,
    "t",
    "2026-12-07",
    "2026-12-13",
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
      today="2026-12-09"
      accountRange={
        range && {
          ...range,
          plans: [{ date: "2026-12-10", name: "w", text: "", load: 80 }],
          rides: [
            {
              id: "r",
              name: "Ride",
              startedAt: Date.parse("2026-12-07T10:00:00Z"),
              durationSeconds: 3600,
              load: 40,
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
  expect(html).toContain("Load 120");
  expect(html).toContain("Projected");
  expect(html).toContain("Fitness 51.2");
  expect(html).toContain("Fatigue 48.3");
});

it("1049-S3 a past week's header counts only what was ridden, with no Projected values", async () => {
  const fetched: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        weeks: [
          {
            weekStart: "2026-11-30",
            rideCount: 1,
            durationSeconds: 3600,
            distanceMeters: 0,
            load: 40,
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
      today="2026-12-09"
      accountRange={
        range && {
          ...range,
          plans: [{ date: "2026-12-02", name: "w", text: "", load: 80 }],
          rides: [
            {
              id: "r",
              name: "Ride",
              startedAt: Date.parse("2026-11-30T10:00:00Z"),
              durationSeconds: 3600,
              load: 40,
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
  expect(html).toContain("Load 40");
  expect(html).not.toContain("Load 120");
  expect(html).not.toContain("Projected");
});

it("1549-S1 a week's Projected names its last day", async () => {
  const fetched: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        weeks: [
          {
            weekStart: "2026-12-07",
            rideCount: 1,
            durationSeconds: 3600,
            distanceMeters: 0,
            load: 120,
            plannedLoad: 80,
            riddenLoad: 40,
            projected: { fitness: 51.2, fatigue: 48.3, form: 2.9 },
          },
        ],
        rides: [],
        plans: [],
      }),
    );
  const range = await cal?.fetchCalendarRange(
    fetched,
    "t",
    "2026-12-07",
    "2026-12-13",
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
      today="2026-12-09"
      accountRange={
        range && {
          ...range,
          plans: [{ date: "2026-12-10", name: "w", text: "", load: 80 }],
          rides: [
            {
              id: "r",
              name: "Ride",
              startedAt: Date.parse("2026-12-07T10:00:00Z"),
              durationSeconds: 3600,
              load: 40,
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
  const text = html.replace(/<[^>]*>/g, "");
  expect(text).toContain(
    "Projected by Sun 13 Dec · Fitness 51.2 · Fatigue 48.3 · Form +2.9",
  );
});

it("1549-S2 a later week names its last day", async () => {
  const fetched: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        weeks: [
          {
            weekStart: "2026-12-14",
            rideCount: 1,
            durationSeconds: 3600,
            distanceMeters: 0,
            load: 120,
            plannedLoad: 80,
            riddenLoad: 40,
            projected: { fitness: 67.7, fatigue: 63.2, form: 4.5 },
          },
        ],
        rides: [],
        plans: [],
      }),
    );
  const range = await cal?.fetchCalendarRange(
    fetched,
    "t",
    "2026-12-14",
    "2026-12-20",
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
      today="2026-12-19"
      accountRange={
        range && {
          ...range,
          plans: [{ date: "2026-12-20", name: "w", text: "", load: 84 }],
          rides: [
            {
              id: "r",
              name: "Ride",
              startedAt: Date.parse("2026-12-14T10:00:00Z"),
              durationSeconds: 3600,
              load: 40,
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
  const text = html.replace(/<[^>]*>/g, "");
  expect(text).toContain(
    "Projected by Sun 20 Dec · Fitness 67.7 · Fatigue 63.2 · Form +4.5",
  );
});
