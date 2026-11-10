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
