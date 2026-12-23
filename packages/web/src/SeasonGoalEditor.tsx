import {
  type SeasonGoal,
  type SeasonGoalForm,
  seasonPlanFromGoalForms,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";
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
      className="season-goal-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const goal = seasonPlanFromGoalForms("70", [form])?.goals[0];
        if (!goal) {
          setError("Check the entry: it needs a name and its dates.");
          return;
        }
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
      <label>
        Kind
        <select
          name="goalKind"
          value={form.kind}
          onChange={(e) => set({ kind: goalKind(e.target.value) })}
        >
          <option value="">Choose a kind</option>
          <option value="peak">Peak for a date</option>
          <option value="raceSeason">Race season</option>
          <option value="base">Base miles</option>
        </select>
      </label>
      <label>
        Goal name
        <input
          ref={name}
          name="goalName"
          autoComplete="off"
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      {form.kind === "peak" ? (
        <label>
          Date
          <input
            type="date"
            name="goalDate"
            value={form.date}
            onChange={(e) => set({ date: e.target.value })}
          />
        </label>
      ) : null}
      {form.kind === "raceSeason" || form.kind === "base" ? (
        <>
          <label>
            Starts
            <input
              type="date"
              name="goalStart"
              value={form.start}
              onChange={(e) => set({ start: e.target.value })}
            />
          </label>
          <label>
            Ends
            <input
              type="date"
              name="goalEnd"
              value={form.end}
              onChange={(e) => set({ end: e.target.value })}
            />
          </label>
        </>
      ) : null}
      {form.kind === "peak" ? (
        <label>
          Target Fitness (optional)
          <input
            name="goalTarget"
            inputMode="numeric"
            autoComplete="off"
            value={form.targetFitness}
            onChange={(e) => set({ targetFitness: e.target.value })}
          />
        </label>
      ) : null}
      {error ? (
        <p role="alert" ref={alertRef} tabIndex={-1}>
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" disabled={busy}>
        Save
      </Button>
      <Button disabled={busy} onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}
