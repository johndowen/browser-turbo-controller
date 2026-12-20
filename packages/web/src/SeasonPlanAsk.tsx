import type { SeasonPlan } from "@turbo/core";
import { SeasonPlanCard } from "./SeasonPlanCard.js";

export type PlanAsk = "open" | "dismissed" | "reopened";

export function SeasonPlanAsk({
  ask,
  onAsk,
  onDismiss,
  onSave,
}: {
  ask: PlanAsk;
  onAsk: () => void;
  onDismiss?: (() => void) | undefined;
  onSave: (plan: SeasonPlan) => Promise<void>;
}) {
  if (ask === "dismissed")
    return (
      <button type="button" onClick={onAsk}>
        Plan your season
      </button>
    );
  return (
    <SeasonPlanCard
      plan={null}
      onSave={onSave}
      onDismiss={onDismiss ?? (() => undefined)}
    />
  );
}
