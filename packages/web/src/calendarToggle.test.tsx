import { describe, expect, it } from "vitest";
import { canPlanDay } from "./planning.js";

describe("Plan buttons on the current week's remaining days", () => {
  const week = [
    "2026-11-09",
    "2026-11-10",
    "2026-11-11",
    "2026-11-12",
    "2026-11-13",
    "2026-11-14",
    "2026-11-15",
  ];
  const offered = (today: string, plans: string[] = []) =>
    week.filter((date) =>
      canPlanDay({ date, plan: plans.includes(date) ? {} : null }, today),
    );

  it("offers Plan from today to the end of the week, not on passed days", () => {
    expect(offered("2026-11-11")).toEqual(week.slice(2));
  });

  it("offers Plan on today alone when today is the last day", () => {
    expect(offered("2026-11-15")).toEqual(["2026-11-15"]);
  });

  it("offers no Plan on a day that already has a plan", () => {
    expect(offered("2026-11-11", ["2026-11-12"])).not.toContain("2026-11-12");
  });

  it("offers no Plan on a day with a completed ride, today included", () => {
    const day = (date: string, rides: unknown[]) => ({
      date,
      plan: null,
      rides,
    });
    expect(canPlanDay(day("2026-11-12", [{}]), "2026-11-12")).toBe(false);
    expect(canPlanDay(day("2026-11-13", [{}]), "2026-11-12")).toBe(false);
    expect(canPlanDay(day("2026-11-12", []), "2026-11-12")).toBe(true);
  });
});
