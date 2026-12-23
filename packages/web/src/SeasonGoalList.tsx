import type { SeasonGoal, SeasonPlan } from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { Button } from "./components.js";
import { dateLabel, weekRangeLabel } from "./format.js";

const KIND = {
  peak: "Peak for a date",
  raceSeason: "Race season",
  base: "Base miles",
} as const;

const first = (g: SeasonGoal) => (g.kind === "peak" ? g.date : g.start);

export function SeasonGoalList({
  plan,
  onSave,
}: {
  plan: SeasonPlan;
  onSave?: ((plan: SeasonPlan) => Promise<void>) | undefined;
}) {
  const [asking, setAsking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking !== null) yes.current?.focus();
  }, [asking]);
  if (plan.goals.length === 0) return null;
  const rows = plan.goals
    .map((goal, index) => ({ goal, index }))
    .sort((a, b) => first(a.goal).localeCompare(first(b.goal)));
  const remove = async (index: number) => {
    if (!onSave) return;
    setBusy(true);
    setFailed(false);
    try {
      await onSave({
        holdFitness: plan.holdFitness,
        goals: plan.goals.filter((_, j) => j !== index),
      });
      setAsking(null);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <ul className="season-goals">
        {rows.map(({ goal, index }) => (
          <li key={index}>
            <span>{goal.name}</span>
            <span>{KIND[goal.kind]}</span>
            <span>
              {goal.kind === "peak"
                ? dateLabel(goal.date)
                : weekRangeLabel(goal.start, goal.end)}
            </span>
            {onSave ? (
              asking === index ? (
                <>
                  <span>Remove {goal.name}?</span>
                  <Button
                    compact
                    variant="danger"
                    ref={yes}
                    disabled={busy}
                    aria-busy={busy}
                    onClick={() => remove(index)}
                  >
                    Yes, remove
                  </Button>
                  <Button
                    compact
                    disabled={busy}
                    onClick={() => setAsking(null)}
                  >
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  compact
                  aria-label={`Remove ${goal.name}`}
                  onClick={() => {
                    setFailed(false);
                    setAsking(index);
                  }}
                >
                  Remove
                </Button>
              )
            ) : null}
          </li>
        ))}
      </ul>
      {failed ? (
        <p role="alert">Your answer did not reach the account. Try again.</p>
      ) : null}
    </>
  );
}
