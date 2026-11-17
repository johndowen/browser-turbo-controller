import { type RideSummary, trainingCalendar } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WeekFitnessValues } from "./CalendarView.js";
import { FitnessBody } from "./FitnessView.js";

const ride = (day: number, load: number): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id: `r${day}`,
  name: "Other ride",
  startedAt: new Date(2030, 0, day, 8).getTime(),
  durationSeconds: 3600,
  load,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const text = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("Fitness screen and Calendar agree", () => {
  it("show the same Fitness, Fatigue and Form for today", () => {
    const today = "2030-01-12";
    const rides = [ride(1, 80), ride(3, 60), ride(8, 90), ride(10, 70)];
    const tc = trainingCalendar({ rides, plans: [], today });
    const fitnessText = text(
      renderToStaticMarkup(
        <FitnessBody
          series={tc.series}
          error={null}
          onStartRide={() => undefined}
        />,
      ),
    );
    const week = tc.weeks.find((w) => w.days.some((d) => d.date === today));
    const calendarText = text(
      renderToStaticMarkup(
        <WeekFitnessValues fitness={week?.fitness ?? null} />,
      ),
    );
    const num = (t: string, label: string) =>
      new RegExp(`${label}\\s*([+-]?\\d+\\.\\d)`).exec(t)?.[1];
    for (const label of ["Fitness", "Fatigue", "Form"]) {
      expect(num(fitnessText, label)).toBeDefined();
      expect(num(fitnessText, label)).toBe(num(calendarText, label));
    }
  });
});

describe("Fitness screen with imported Rides before a recent Starting form", () => {
  const render = (series: Parameters<typeof FitnessBody>[0]["series"]) =>
    text(
      renderToStaticMarkup(
        <FitnessBody series={series} error={null} onStartRide={() => {}} />,
      ),
    );
  it("draws the chart from 42 imported days when the Starting form is dated 4 days ago", () => {
    const rides = Array.from({ length: 42 }, (_, i) => ride(i + 1, 60));
    const tc = trainingCalendar({
      rides,
      plans: [],
      today: "2030-02-15",
      start: { date: "2030-02-11", fitness: 20, fatigue: 20 },
    });
    expect(tc.series[0]?.date).toBe("2030-01-01");
    const out = render(tc.series);
    expect(out).not.toContain("need at least 7 days");
    expect(out).toContain("Daily Load");
  });
  it("shows three cards and the short sentence with only a Starting form and few Rides", () => {
    const tc = trainingCalendar({
      rides: [ride(11, 60)],
      plans: [],
      today: "2030-01-15",
      start: { date: "2030-01-11", fitness: 20, fatigue: 20 },
    });
    const out = render(tc.series);
    expect(out).toContain("Fitness");
    expect(out).toContain("Fatigue");
    expect(out).toContain("Form");
    expect(out).toMatch(/only \d days ago/);
    expect(out).not.toContain("Daily Load");
  });
});

describe("Fitness chart next month range", () => {
  it("offers next month and shows the Calendar's projected values", () => {
    const rides = [ride(1, 80), ride(3, 60), ride(8, 90), ride(10, 70)];
    const tc = trainingCalendar({
      rides,
      plans: [{ date: "2030-01-15", name: "P", text: "10m 50%", load: 100 }],
      today: "2030-01-12",
    });
    const out = renderToStaticMarkup(
      <FitnessBody
        series={tc.series}
        forecast={tc.forecast}
        error={null}
        onStartRide={() => undefined}
        initialRange="next month"
      />,
    );
    expect(out).toContain("next month");
    expect(out).toContain("projected");
    expect(tc.forecast.at(-1)?.date).toBe("2030-02-11");
    expect(text(out)).toContain("to 2030-02-11");
  });
});
