import {
  type SeasonGoal,
  type SeasonGoalForm,
  type SeasonPlan,
  seasonPlanGoalForms,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { Button } from "./components.js";
import { dateLabel, weekRangeLabel } from "./format.js";
import { SeasonGoalEditor } from "./SeasonGoalEditor.js";

const KIND = {
  peak: "Peak for a date",
  raceSeason: "Race season",
  base: "Base miles",
} as const;

const blankGoal: SeasonGoalForm = {
  kind: "",
  name: "",
  date: "",
  start: "",
  end: "",
  targetFitness: "",
};

const first = (g: SeasonGoal) => (g.kind === "peak" ? g.date : g.start);

export function SeasonGoalList({
  plan,
  onSave,
}: {
  plan: SeasonPlan;
  onSave?: ((plan: SeasonPlan) => Promise<void>) | undefined;
}) {
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [asking, setAsking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking !== null) yes.current?.focus();
  }, [asking]);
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
  const saveGoal = async (goal: SeasonGoal) => {
    if (!onSave || editing === null) return;
    await onSave({
      holdFitness: plan.holdFitness,
      goals:
        editing === "new"
          ? [...plan.goals, goal]
          : plan.goals.map((g, j) => (j === editing ? goal : g)),
    });
    setEditing(null);
  };
  const editor = (initial: SeasonGoalForm) => (
    <SeasonGoalEditor
      initial={initial}
      onSave={saveGoal}
      onCancel={() => setEditing(null)}
    />
  );
  const rowActions = (goal: SeasonGoal, index: number) => {
    if (!onSave) return null;
    if (asking !== index) {
      return (
        <div className="form-actions">
          <Button
            compact
            aria-label={`Edit ${goal.name}`}
            onClick={() => {
              setFailed(false);
              setAsking(null);
              setEditing(index);
            }}
          >
            Edit
          </Button>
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
        </div>
      );
    }
    return (
      <div className="form-actions">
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
        <Button compact disabled={busy} onClick={() => setAsking(null)}>
          Cancel
        </Button>
      </div>
    );
  };
  return (
    <>
      {rows.length > 0 ? (
        <ul className="season-goals">
          {rows.map(({ goal, index }) => (
            <li key={index}>
              {editing === index ? (
                editor(seasonPlanGoalForms(plan)[index] ?? blankGoal)
              ) : (
                <>
                  <span>{goal.name}</span>
                  <span>{KIND[goal.kind]}</span>
                  <span>
                    {goal.kind === "peak"
                      ? dateLabel(goal.date)
                      : weekRangeLabel(goal.start, goal.end)}
                  </span>
                  {rowActions(goal, index)}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {editing === "new" ? editor(blankGoal) : null}
      {onSave && editing !== "new" ? (
        <div className="form-actions">
          <Button
            onClick={() => {
              setFailed(false);
              setAsking(null);
              setEditing("new");
            }}
          >
            Add a race, season or base
          </Button>
        </div>
      ) : null}
      {failed ? (
        <p role="alert">Your answer did not reach the account. Try again.</p>
      ) : null}
    </>
  );
}
