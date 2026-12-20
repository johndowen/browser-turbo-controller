import { type SeasonPlan, seasonPhase } from "@turbo/core";

export function SeasonPhaseLine({
  plan,
  today,
}: {
  plan: SeasonPlan | null;
  today: string;
}) {
  if (!plan) return null;
  return <p className="season-phase">{seasonPhase(plan, today).reason}</p>;
}
