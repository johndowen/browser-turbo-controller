import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { PlanningCalendar } from "./PlanningCalendar.js";

const today = "2030-01-12";
const ride = (name: string, day: number, hour: number): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id: name,
  name,
  startedAt: new Date(2030, 0, day, hour).getTime(),
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

const render = async (rides: RideSummary[], narrow: boolean, plan?: string) => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setFtp(200);
  if (plan) await library.planWorkout(plan, "Later workout", "-30m 100%");
  return renderToStaticMarkup(
    <CalendarView
      rideFiles={memoryRideFileStore()}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      initialRides={rides}
      today={today}
      narrow={narrow}
    />,
  );
};
const order = (html: string, names: string[]) =>
  names
    .map((n) => [n, html.indexOf(`<b>${n}</b>`)] as const)
    .sort((a, b) => a[1] - b[1])
    .map(([n]) => n);

describe("992 Calendar order on a narrow screen", () => {
  it("992-S1 shows today's Ride first, then Friday back to Monday", async () => {
    const rides = [
      ride("Mon", 7, 8),
      ride("Tue", 8, 8),
      ride("Wed", 9, 8),
      ride("Thu", 10, 8),
      ride("Fri", 11, 8),
      ride("Sat", 12, 8),
    ];
    const html = await render(rides, true);
    expect(order(html, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])).toEqual([
      "Sat",
      "Fri",
      "Thu",
      "Wed",
      "Tue",
      "Mon",
    ]);
  });

  it("992-S1 keeps Monday to Sunday on a wide screen", async () => {
    const rides = [ride("Mon", 7, 8), ride("Fri", 11, 8), ride("Sat", 12, 8)];
    const html = await render(rides, false);
    expect(order(html, ["Mon", "Fri", "Sat"])).toEqual(["Mon", "Fri", "Sat"]);
  });

  it("992-S2 puts the evening Ride above the morning Ride", async () => {
    const html = await render(
      [ride("Morning", 12, 7), ride("Evening", 12, 19)],
      true,
    );
    expect(order(html, ["Morning", "Evening"])).toEqual(["Evening", "Morning"]);
  });

  it("992-S3 starts the week list at today and leaves later days to Plan ahead", async () => {
    const html = await render([ride("Sat", 12, 8)], true, "2030-01-13");
    expect(html).not.toContain("Later workout");
    const dayNames = [...html.matchAll(/calendar-day-name">([^<]*)</g)].map(
      (m) => m[1],
    );
    expect(dayNames[0]).toMatch(/^Sat/);
    expect(dayNames.some((n) => n?.startsWith("Sun"))).toBe(false);
    expect(html).toMatch(/aria-expanded="false"[^>]*>.*Plan ahead/);
  });

  it("992-S3 holds the later Planned Workout in Plan ahead when opened", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    await library.setFtp(200);
    await library.planWorkout("2030-01-13", "Later workout", "-30m 100%");
    const html = renderToStaticMarkup(
      <PlanningCalendar
        library={library}
        onChange={() => undefined}
        today={today}
        initialOpen
      />,
    );
    expect(html).toContain("Later workout");
  });
});
