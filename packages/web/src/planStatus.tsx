import type { TrainingDay, TrainingProjection } from "@turbo/core";
import { Card } from "./components.js";

const oneDecimal = (v: number) => v.toFixed(1);
const signed = (v: number) => `${v > 0 ? "+" : ""}${oneDecimal(v)}`;

export const percentText = (day: TrainingDay | undefined): string | null =>
  day?.status === "achieved" && day.percent !== null
    ? `${Math.round(day.percent)}% of plan`
    : null;

export function WeekPlanSummary({
  week,
  projected,
}: {
  week: TrainingProjection;
  projected: boolean;
}) {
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

export function WeekPlanLoads({ week }: { week: TrainingProjection }) {
  return (
    <>
      <span>Planned Load {Math.round(week.plannedLoad)}</span>
      <span>Ridden Load {Math.round(week.riddenLoad)}</span>
    </>
  );
}

export function NotRiddenCard({ name }: { name: string }) {
  return (
    <Card compact status="muted" className="plan-not-ridden">
      <b>{name}</b>
      <span>Not ridden</span>
    </Card>
  );
}
