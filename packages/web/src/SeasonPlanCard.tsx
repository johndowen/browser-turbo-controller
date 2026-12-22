import {
  type SeasonGoalForm,
  type SeasonPlan,
  seasonPlanFromGoalForms,
  seasonPlanGoalForms,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";

const goalKind = (value: string): SeasonGoalForm["kind"] =>
  value === "peak" || value === "raceSeason" || value === "base" ? value : "";

export function SeasonPlanCard({
  plan,
  onSave,
  onDone,
  onDismiss,
}: {
  plan: SeasonPlan | null;
  onSave?: ((plan: SeasonPlan) => Promise<void>) | undefined;
  onDone?: (() => void) | undefined;
  onDismiss?: (() => void) | undefined;
}) {
  const [text, setText] = useState(
    plan && onDone && plan.holdFitness != null ? String(plan.holdFitness) : "",
  );
  const [error, setError] = useState<string | null>(null);
  const emptyGoal: SeasonGoalForm = {
    kind: "",
    name: "",
    date: "",
    start: "",
    end: "",
    targetFitness: "",
  };
  const nextId = useRef(0);
  const [rows, setRows] = useState<{ id: number; form: SeasonGoalForm }[]>(() =>
    (plan && onDone && plan.goals.length > 0
      ? seasonPlanGoalForms(plan)
      : [emptyGoal]
    ).map((form) => ({ id: nextId.current++, form })),
  );
  const goals = rows.map((r) => r.form);
  const setGoal = (i: number, patch: Partial<SeasonGoalForm>) =>
    setRows((all) =>
      all.map((r, j) =>
        j === i ? { ...r, form: { ...r.form, ...patch } } : r,
      ),
    );
  const alertRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);
  if ((plan && !onDone) || !onSave) return null;
  return (
    <form
      className="card season-plan"
      onSubmit={(e) => {
        e.preventDefault();
        const next = seasonPlanFromGoalForms(text, goals);
        if (!next) {
          setError(
            "Check the plan: a Fitness from 1 to 200, and a goal needs its name and dates.",
          );
          return;
        }
        setError(null);
        onSave(next)
          .then(() => onDone?.())
          .catch(() =>
            setError("Your answer did not reach the account. Try again."),
          );
      }}
    >
      <h3>
        {onDone ? "Change your season plan" : "What's your plan this season?"}
      </h3>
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
      {rows.map(({ id, form: g }, i) => (
        <fieldset key={id}>
          <legend>
            {goals.length > 1 || onDone ? `Goal ${i + 1}` : "A goal (optional)"}
          </legend>
          <label>
            Kind
            <select
              name="goalKind"
              value={g.kind}
              onChange={(e) => setGoal(i, { kind: goalKind(e.target.value) })}
            >
              <option value="">No goal</option>
              <option value="peak">Peak for a date</option>
              <option value="raceSeason">Race season</option>
              <option value="base">Base miles</option>
            </select>
          </label>
          <label>
            Goal name
            <input
              name="goalName"
              autoComplete="off"
              value={g.name}
              onChange={(e) => setGoal(i, { name: e.target.value })}
            />
          </label>
          <label>
            Date (peak)
            <input
              type="date"
              name="goalDate"
              value={g.date}
              onChange={(e) => setGoal(i, { date: e.target.value })}
            />
          </label>
          <label>
            Starts (race season or base miles)
            <input
              type="date"
              name="goalStart"
              value={g.start}
              onChange={(e) => setGoal(i, { start: e.target.value })}
            />
          </label>
          <label>
            Ends (race season or base miles)
            <input
              type="date"
              name="goalEnd"
              value={g.end}
              onChange={(e) => setGoal(i, { end: e.target.value })}
            />
          </label>
          <label>
            Target Fitness (optional)
            <input
              name="goalTarget"
              inputMode="numeric"
              autoComplete="off"
              value={g.targetFitness}
              onChange={(e) => setGoal(i, { targetFitness: e.target.value })}
            />
          </label>
          {goals.length > 1 || goals[0]?.kind ? (
            <button
              type="button"
              onClick={() => setRows((all) => all.filter((_, j) => j !== i))}
            >
              Remove goal {i + 1}
            </button>
          ) : null}
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() =>
          setRows((all) => [...all, { id: nextId.current++, form: emptyGoal }])
        }
      >
        Add another goal
      </button>
      {error ? (
        <p role="alert" ref={alertRef} tabIndex={-1}>
          {error}
        </p>
      ) : null}
      <button type="submit">Save plan</button>
      {onDone ? (
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      ) : null}
      {!onDone && !plan && onDismiss ? (
        <button type="button" onClick={onDismiss}>
          Not now
        </button>
      ) : null}
    </form>
  );
}
