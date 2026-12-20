import {
  type SeasonPlan,
  type SeasonPlanForm,
  seasonPlanFormFrom,
  seasonPlanFromForm,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";

const goalKind = (value: string): SeasonPlanForm["goal"]["kind"] =>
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
  const initial = plan && onDone ? seasonPlanFormFrom(plan) : null;
  const [text, setText] = useState(initial?.holdFitness ?? "");
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<SeasonPlanForm["goal"]["kind"]>(
    initial?.goal.kind ?? "",
  );
  const [name, setName] = useState(initial?.goal.name ?? "");
  const [date, setDate] = useState(initial?.goal.date ?? "");
  const [start, setStart] = useState(initial?.goal.start ?? "");
  const [end, setEnd] = useState(initial?.goal.end ?? "");
  const [target, setTarget] = useState(initial?.goal.targetFitness ?? "");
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
        const next = seasonPlanFromForm({
          holdFitness: text,
          goal: { kind, name, date, start, end, targetFitness: target },
        });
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
      <fieldset>
        <legend>A goal (optional)</legend>
        <label>
          Kind
          <select
            name="goalKind"
            value={kind}
            onChange={(e) => setKind(goalKind(e.target.value))}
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
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Date (peak)
          <input
            type="date"
            name="goalDate"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Starts (race season or base miles)
          <input
            type="date"
            name="goalStart"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          Ends (race season or base miles)
          <input
            type="date"
            name="goalEnd"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <label>
          Target Fitness (optional)
          <input
            name="goalTarget"
            inputMode="numeric"
            autoComplete="off"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </label>
      </fieldset>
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
