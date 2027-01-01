import type { TrainingDay, TrainingProjection } from "@turbo/core";
import { Card } from "./components.js";

export const percentText = (day: TrainingDay | undefined): string | null =>
  day?.status === "achieved" && day.percent !== null
    ? `${Math.round(day.percent)}% of plan`
    : null;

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
