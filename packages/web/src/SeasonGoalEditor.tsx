import {
  type SeasonGoal,
  type SeasonGoalForm,
  type SeasonGoalMistakes,
  seasonGoalMistakes,
  seasonPlanFromGoalForms,
} from "@turbo/core";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./components.js";

const goalKind = (value: string): SeasonGoalForm["kind"] =>
  value === "peak" || value === "raceSeason" || value === "base" ? value : "";

export function SeasonGoalEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: SeasonGoalForm;
  onSave: (goal: SeasonGoal) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mistakes, setMistakes] = useState<SeasonGoalMistakes>({});
  const [focusTick, setFocusTick] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const uid = useId();
  const fields = [
    ["kind", "goalKind"],
    ["name", "goalName"],
    ["date", "goalDate"],
    ["start", "goalStart"],
    ["end", "goalEnd"],
    ["targetFitness", "goalTarget"],
  ] as const;
  // biome-ignore lint/correctness/useExhaustiveDependencies: focus only when a save is refused
  useEffect(() => {
    if (focusTick === 0) return;
    for (const [key, field] of fields) {
      if (mistakes[key]) {
        formRef.current
          ?.querySelector<HTMLElement>(`[name="${field}"]`)
          ?.focus();
        return;
      }
    }
  }, [focusTick]);
  const msgId = (k: string) => `${uid}-${k}`;
  const bad = (k: keyof SeasonGoalMistakes) =>
    mistakes[k]
      ? { "aria-describedby": msgId(k), "aria-invalid": true as const }
      : {};
  const note = (k: keyof SeasonGoalMistakes) =>
    mistakes[k] ? (
      <span id={msgId(k)} className="msg--error field__message">
        {mistakes[k]}
      </span>
    ) : null;
  const name = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    name.current?.focus();
  }, []);
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);
  const set = (patch: Partial<SeasonGoalForm>) =>
    setForm((f) => ({ ...f, ...patch }));
  return (
    <form
      ref={formRef}
      className="season-goal-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const found = seasonGoalMistakes(form);
        if (Object.keys(found).length > 0) {
          setMistakes(found);
          setError(null);
          setFocusTick((n) => n + 1);
          return;
        }
        const goal = seasonPlanFromGoalForms("70", [form])?.goals[0];
        if (!goal) return;
        setMistakes({});
        setError(null);
        setBusy(true);
        try {
          await onSave(goal);
        } catch {
          setError("Your answer did not reach the account. Try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="field__label">
        Kind
        <select
          className="field__control"
          name="goalKind"
          {...bad("kind")}
          value={form.kind}
          onChange={(e) => set({ kind: goalKind(e.target.value) })}
        >
          <option value="">Choose a kind</option>
          <option value="peak">Peak for a date</option>
          <option value="raceSeason">Race season</option>
          <option value="base">Base miles</option>
        </select>
      </label>
      {note("kind")}
      <label className="field__label">
        Goal name
        <input
          ref={name}
          name="goalName"
          {...bad("name")}
          className="field__control"
          autoComplete="off"
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      {note("name")}
      {form.kind === "peak" ? (
        <>
          <label className="field__label">
            Date
            <input
              type="date"
              name="goalDate"
              {...bad("date")}
              className="field__control"
              value={form.date}
              onChange={(e) => set({ date: e.target.value })}
            />
          </label>
          {note("date")}
        </>
      ) : null}
      {form.kind === "raceSeason" || form.kind === "base" ? (
        <>
          <label className="field__label">
            Starts
            <input
              type="date"
              name="goalStart"
              {...bad("start")}
              className="field__control"
              value={form.start}
              onChange={(e) => set({ start: e.target.value })}
            />
          </label>
          {note("start")}
          <label className="field__label">
            Ends
            <input
              type="date"
              name="goalEnd"
              {...bad("end")}
              className="field__control"
              value={form.end}
              onChange={(e) => set({ end: e.target.value })}
            />
          </label>
          {note("end")}
        </>
      ) : null}
      {form.kind === "peak" ? (
        <>
          <label className="field__label">
            Target Fitness (optional)
            <input
              name="goalTarget"
              {...bad("targetFitness")}
              className="field__control"
              inputMode="numeric"
              autoComplete="off"
              value={form.targetFitness}
              onChange={(e) => set({ targetFitness: e.target.value })}
            />
          </label>
          {note("targetFitness")}
        </>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="msg--error field__message"
          ref={alertRef}
          tabIndex={-1}
        >
          {error}
        </p>
      ) : null}
      <div className="form-actions">
        <Button type="submit" variant="primary" disabled={busy}>
          Save
        </Button>
        <Button disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
