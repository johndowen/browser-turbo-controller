import type { SeasonPlan } from "@turbo/core";
import { type ComponentProps, useState } from "react";
import { Button } from "./components.js";
import type { AccountRider } from "./RiderForm.js";
import { SeasonGoalList } from "./SeasonGoalList.js";
import { SeasonPhaseLine } from "./SeasonPhaseLine.js";
import { SeasonPlanCard } from "./SeasonPlanCard.js";
import { SeasonPlanSteps } from "./SeasonPlanSteps.js";

export function seasonPlanSave(
  account: AccountRider | undefined,
): ((plan: SeasonPlan) => Promise<void>) | undefined {
  const save = account?.onSaveAsync;
  if (!save) return undefined;
  return (plan) => save("seasonPlan", plan);
}

export function SeasonPlanSettings({
  plan,
  today,
  onSave,
  fitnessToday = null,
  start,
}: {
  plan: SeasonPlan | null;
  today: string;
  onSave?: ((plan: SeasonPlan) => Promise<void>) | undefined;
  fitnessToday?: number | null;
  start?: ComponentProps<typeof SeasonPlanSteps>["start"];
}) {
  const [editing, setEditing] = useState<false | "steps" | "card">(
    start && plan === null ? "steps" : false,
  );
  if (editing === "steps" && onSave)
    return (
      <SeasonPlanSteps
        {...(start ? { start } : {})}
        fitnessToday={fitnessToday}
        onSave={onSave}
        onSkip={() => setEditing(false)}
        onDone={() => setEditing(false)}
      />
    );
  if (editing === "card" && onSave)
    return (
      <SeasonPlanCard
        plan={plan}
        onSave={onSave}
        onDone={() => setEditing(false)}
      />
    );
  return (
    <>
      {plan ? (
        <SeasonPhaseLine plan={plan} today={today} />
      ) : (
        <p className="season-phase">No season plan yet.</p>
      )}
      {plan ? <SeasonGoalList plan={plan} onSave={onSave} /> : null}
      {onSave ? (
        <Button onClick={() => setEditing(plan ? "card" : "steps")}>
          {plan ? "Change plan" : "Plan your season"}
        </Button>
      ) : null}
    </>
  );
}
