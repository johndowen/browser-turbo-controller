import type { SeasonPlan } from "@turbo/core";
import { useState } from "react";
import { Button } from "./components.js";
import type { AccountRider } from "./RiderForm.js";
import { SeasonPhaseLine } from "./SeasonPhaseLine.js";
import { SeasonPlanCard } from "./SeasonPlanCard.js";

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
}: {
  plan: SeasonPlan | null;
  today: string;
  onSave?: ((plan: SeasonPlan) => Promise<void>) | undefined;
}) {
  const [editing, setEditing] = useState(false);
  if (editing && onSave)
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
      {onSave ? (
        <Button onClick={() => setEditing(true)}>
          {plan ? "Change plan" : "Plan your season"}
        </Button>
      ) : null}
    </>
  );
}
