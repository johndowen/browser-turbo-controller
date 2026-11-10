import {
  type FitnessInput,
  linkPlans,
  type PlanLink,
  type PlannedWorkout,
  type PlanRide,
  projectWeeks,
  type WeekProjection,
} from "@turbo/core";
import { Card } from "./components.js";

const oneDecimal = (v: number) => v.toFixed(1);
const signed = (v: number) => `${v > 0 ? "+" : ""}${oneDecimal(v)}`;

/** Plan links by date and week projections by week start, for the given plans and Rides. */
export function planStatus(
  plans: readonly PlannedWorkout[],
  rides: readonly PlanRide[],
  today: string,
  start?: FitnessInput["start"],
) {
  const links = new Map(
    linkPlans(plans, rides, today).map((l) => [l.plan.date, l]),
  );
  const projections = new Map(
    projectWeeks(plans, rides, today, start).map((w) => [w.weekStart, w]),
  );
  return { links, projections };
}

/** "80% of plan" for an achieved plan with a known percentage (may exceed 100). */
export const percentText = (link: PlanLink | undefined): string | null =>
  link?.status === "achieved" && link.percent !== null
    ? `${Math.round(link.percent)}% of plan`
    : null;

/** A week is projected when any of its days is today or later. */
export const isProjectedWeek = (weekStart: string, today: string): boolean => {
  const [y = 0, m = 1, d = 1] = weekStart.split("-").map(Number);
  const end = new Date(y, m - 1, d + 6);
  const key = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
  return key >= today;
};

/** Planned and ridden Load for a week, with the end-of-week Fitness, Fatigue and Form (labelled Projected when future days are involved). */
export function WeekPlanSummary({
  week,
  today,
}: {
  week: WeekProjection;
  today: string;
}) {
  const projected = isProjectedWeek(week.weekStart, today);
  return (
    <p className="plan-week-summary">
      <span>Planned Load {Math.round(week.plannedLoad)}</span>
      <span>Ridden Load {Math.round(week.riddenLoad)}</span>
      {week.projected ? (
        <span>
          {projected ? <i className="plan-projected">Projected </i> : null}
          Fitness {oneDecimal(week.projected.fitness)} · Fatigue{" "}
          {oneDecimal(week.projected.fatigue)} · Form{" "}
          {signed(week.projected.form)}
        </span>
      ) : null}
    </p>
  );
}

/** Muted card for a past Planned Workout nobody rode; not an error. */
export function NotRiddenCard({ name }: { name: string }) {
  return (
    <Card compact status="muted" className="plan-not-ridden">
      <b>{name}</b>
      <span>Not ridden</span>
    </Card>
  );
}
