import { holdFitnessPlan, type SeasonPlan } from "@turbo/core";
import { useState } from "react";

export function SeasonPlanCard({
  plan,
  onSave,
}: {
  plan: SeasonPlan | null;
  onSave?: ((plan: SeasonPlan) => Promise<void>) | undefined;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (plan || !onSave) return null;
  return (
    <form
      className="card season-plan"
      onSubmit={(e) => {
        e.preventDefault();
        const next = holdFitnessPlan(text, null);
        if (!next) {
          setError("Enter a whole number from 1 to 200.");
          return;
        }
        setError(null);
        onSave(next).catch(() =>
          setError("Your answer did not reach the account. Try again."),
        );
      }}
    >
      <h3>What's your plan this season?</h3>
      <label>
        Fitness to hold all year
        <input
          name="holdFitness"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {error ? <p role="alert">{error}</p> : null}
      <button type="submit">Save plan</button>
    </form>
  );
}
