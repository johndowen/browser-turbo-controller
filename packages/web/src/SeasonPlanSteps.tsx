import {
  type SeasonAim,
  type SeasonGoalForm,
  type SeasonGoalMistakes,
  type SeasonPlan,
  seasonGoalFormsFor,
  seasonGoalMistakes,
  seasonPlanFromGoalForms,
  seasonPlanGoalForms,
  seasonPlanSummary,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { Button } from "./components.js";

type Start =
  | { step: "aims" }
  | { step: "goals"; goals: SeasonGoalForm[] }
  | { step: "fitness"; goals: SeasonGoalForm[] }
  | { step: "summary"; plan: SeasonPlan }
  | { step: "saved" };
type Step = Start["step"];

const startGoals = (start: Start): SeasonGoalForm[] => {
  if (start.step === "goals" || start.step === "fitness") return start.goals;
  if (start.step === "summary") return seasonPlanGoalForms(start.plan);
  return [];
};

const startHold = (start: Start, todayText: string): string => {
  if (start.step !== "summary") return todayText;
  return start.plan.holdFitness === null ? "" : String(start.plan.holdFitness);
};
type Kind = "peak" | "raceSeason" | "base";

const aimOf = (value: string): SeasonAim | null =>
  value === "event" || value === "season" || value === "base" || value === "fit"
    ? value
    : null;

const aimChoices: { aim: SeasonAim; label: string }[] = [
  { aim: "event", label: "A race or event on a date" },
  { aim: "season", label: "A racing season" },
  { aim: "base", label: "Building base miles" },
  { aim: "fit", label: "Just staying fit" },
];

const kindAim: Record<Kind, SeasonAim> = {
  peak: "event",
  raceSeason: "season",
  base: "base",
};
const legends: Record<Kind, string> = {
  peak: "A race or event",
  raceSeason: "A racing season",
  base: "Base miles",
};
const addLabels: Record<Kind, string> = {
  peak: "Add another event",
  raceSeason: "Add another racing season",
  base: "Add another base period",
};
const kinds: Kind[] = ["peak", "raceSeason", "base"];

const kindOf = (f: SeasonGoalForm): Kind | null =>
  f.kind === "" ? null : f.kind;

export function SeasonPlanSteps({
  start = { step: "aims" },
  onSkip,
  fitnessToday = null,
  onSave,
  onDone,
}: {
  start?: Start;
  onSkip?: () => void;
  fitnessToday?: number | null;
  onSave?: (plan: SeasonPlan) => Promise<void>;
  onDone?: () => void;
}) {
  const todayText =
    fitnessToday !== null &&
    Math.round(fitnessToday) >= 1 &&
    Math.round(fitnessToday) <= 200
      ? String(Math.round(fitnessToday))
      : "";
  const nextId = useRef(0);
  const [step, setStep] = useState<Step>(start.step);
  const [hold, setHold] = useState(startHold(start, todayText));
  const [plan, setPlan] = useState<SeasonPlan | null>(
    start.step === "summary" ? start.plan : null,
  );
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<{ id: number; form: SeasonGoalForm }[]>(() =>
    startGoals(start).map((form) => ({
      id: nextId.current++,
      form,
    })),
  );
  const [aims, setAims] = useState<SeasonAim[]>(() =>
    start.step === "goals" || start.step === "fitness"
      ? start.goals.flatMap((f) => {
          const k = kindOf(f);
          return k ? [kindAim[k]] : [];
        })
      : [],
  );
  const [error, setError] = useState(false);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const [mistakes, setMistakes] = useState<Record<number, SeasonGoalMistakes>>(
    {},
  );
  const [focusTick, setFocusTick] = useState(0);
  const goalsForm = useRef<HTMLFormElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: focus only when a save is refused
  useEffect(() => {
    if (focusTick === 0) return;
    const order = ["name", "date", "start", "end", "targetFitness"] as const;
    for (const r of rows) {
      const m = mistakes[r.id];
      const key = m && order.find((k) => m[k]);
      if (key) {
        goalsForm.current
          ?.querySelector<HTMLElement>(
            `[data-row="${r.id}"][data-key="${key}"]`,
          )
          ?.focus();
        return;
      }
    }
  }, [focusTick]);
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  if (step === "aims") {
    return (
      <form
        className="season-plan form-stack"
        onSubmit={(e) => e.preventDefault()}
      >
        <fieldset className="settings__choices">
          <legend className="field__label">
            What are you training for this season?
          </legend>
          {aimChoices.map(({ aim, label }) => (
            <label key={aim} className="radio-option">
              <input
                type="checkbox"
                name="seasonAim"
                value={aim}
                checked={aims.includes(aim)}
                onChange={(e) => {
                  const picked = aimOf(e.target.value);
                  if (!picked) return;
                  setAims((all) =>
                    e.target.checked
                      ? [...all, picked]
                      : all.filter((a) => a !== picked),
                  );
                }}
              />
              {label}
            </label>
          ))}
          {error ? (
            <p
              role="alert"
              className="msg--error field__message"
              ref={alertRef}
              tabIndex={-1}
            >
              Choose at least one.
            </p>
          ) : null}
        </fieldset>
        <div className="form-actions">
          <Button
            variant="primary"
            onClick={() => {
              if (aims.length === 0) {
                setError(true);
                return;
              }
              setError(false);
              const kept = rows.filter((r) => {
                const k = kindOf(r.form);
                return k !== null && aims.includes(kindAim[k]);
              });
              const fresh = seasonGoalFormsFor(aims).filter((f) => {
                const k = kindOf(f);
                return !kept.some((r) => kindOf(r.form) === k);
              });
              const all = [
                ...kept,
                ...fresh.map((form) => ({ id: nextId.current++, form })),
              ];
              setRows(
                kinds.flatMap((k) => all.filter((r) => kindOf(r.form) === k)),
              );
              setStep(
                aims.length === 1 && aims[0] === "fit" ? "fitness" : "goals",
              );
            }}
          >
            Next
          </Button>
          {onSkip ? <Button onClick={onSkip}>Skip</Button> : null}
        </div>
      </form>
    );
  }

  if (step === "fitness") {
    return (
      <form
        className="season-plan form-stack"
        onSubmit={(e) => e.preventDefault()}
      >
        <label className="field__label">
          Fitness to keep all year
          <input
            name="holdFitness"
            className="field__control"
            inputMode="numeric"
            autoComplete="off"
            value={hold}
            onChange={(e) => setHold(e.target.value)}
          />
        </label>
        {todayText !== "" && hold === todayText ? (
          <p className="note">
            This is your Fitness today. Leave it empty if you don't want one.
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="msg--error field__message"
            ref={alertRef}
            tabIndex={-1}
          >
            Check your answers: a Fitness from 1 to 200, and each race, season
            or base needs its name and dates.
          </p>
        ) : null}
        <div className="form-actions">
          <Button
            variant="primary"
            onClick={() => {
              const forms = rows.map((r) => r.form);
              const made =
                hold.trim() === "" && forms.length === 0
                  ? { holdFitness: null, goals: [] }
                  : seasonPlanFromGoalForms(hold, forms);
              if (!made) {
                setError(true);
                return;
              }
              setError(false);
              setPlan(made);
              setStep("summary");
            }}
          >
            Next
          </Button>
          <Button
            onClick={() => {
              setError(false);
              setStep(rows.length > 0 ? "goals" : "aims");
            }}
          >
            Back
          </Button>
        </div>
      </form>
    );
  }

  if (step === "summary" && plan) {
    return (
      <form
        className="season-plan form-stack"
        onSubmit={(e) => e.preventDefault()}
      >
        <p>{seasonPlanSummary(plan)}</p>
        {error ? (
          <p
            role="alert"
            className="msg--error field__message"
            ref={alertRef}
            tabIndex={-1}
          >
            Your answer did not reach the account. Try again.
          </p>
        ) : null}
        <div className="form-actions">
          {onSave ? (
            <Button
              variant="primary"
              disabled={saving}
              aria-busy={saving}
              onClick={() => {
                setSaving(true);
                setError(false);
                onSave(plan).then(
                  () => {
                    setSaving(false);
                    setStep("saved");
                  },
                  () => {
                    setSaving(false);
                    setError(true);
                  },
                );
              }}
            >
              Save
            </Button>
          ) : null}
          <Button onClick={() => setStep("fitness")}>Back</Button>
        </div>
      </form>
    );
  }

  if (step === "saved") {
    return (
      <form
        className="season-plan form-stack"
        onSubmit={(e) => e.preventDefault()}
      >
        <p>You can change this any time in Settings.</p>
        <div className="form-actions">
          <Button variant="primary" onClick={onDone}>
            Done
          </Button>
        </div>
      </form>
    );
  }

  const setGoal = (id: number, patch: Partial<SeasonGoalForm>) =>
    setRows((all) =>
      all.map((r) =>
        r.id === id ? { ...r, form: { ...r.form, ...patch } } : r,
      ),
    );
  const add = (kind: Kind) =>
    setRows((all) => {
      const at = all.map((r) => kindOf(r.form)).lastIndexOf(kind);
      const rows = seasonGoalFormsFor([kindAim[kind]]).map((form) => ({
        id: nextId.current++,
        form,
      }));
      return [...all.slice(0, at + 1), ...rows, ...all.slice(at + 1)];
    });
  const present = kinds.filter((k) => rows.some((r) => kindOf(r.form) === k));
  const attrs = (id: number, key: keyof SeasonGoalMistakes) =>
    mistakes[id]?.[key]
      ? {
          "data-row": id,
          "data-key": key,
          "aria-invalid": true as const,
          "aria-describedby": `season-mistake-${id}-${key}`,
        }
      : { "data-row": id, "data-key": key };
  const note = (id: number, key: keyof SeasonGoalMistakes) =>
    mistakes[id]?.[key] ? (
      <span
        id={`season-mistake-${id}-${key}`}
        className="msg--error field__message"
      >
        {mistakes[id]?.[key]}
      </span>
    ) : null;
  return (
    <form
      ref={goalsForm}
      className="season-plan form-stack"
      onSubmit={(e) => e.preventDefault()}
    >
      {rows.map(({ id, form: g }) => {
        const kind = kindOf(g);
        if (!kind) return null;
        return (
          <fieldset key={id} className="field-group form-stack">
            <legend className="field__label">{legends[kind]}</legend>
            <label className="field__label">
              Goal name
              <input
                name="goalName"
                {...attrs(id, "name")}
                className="field__control"
                autoComplete="off"
                value={g.name}
                onChange={(e) => setGoal(id, { name: e.target.value })}
              />
            </label>
            {note(id, "name")}
            {kind === "peak" ? (
              <>
                <label className="field__label">
                  Date
                  <input
                    type="date"
                    name="goalDate"
                    {...attrs(id, "date")}
                    className="field__control"
                    value={g.date}
                    onChange={(e) => setGoal(id, { date: e.target.value })}
                  />
                </label>
                {note(id, "date")}
                <label className="field__label">
                  Fitness for the day (optional)
                  <input
                    name="goalTarget"
                    {...attrs(id, "targetFitness")}
                    className="field__control"
                    inputMode="numeric"
                    autoComplete="off"
                    value={g.targetFitness}
                    onChange={(e) =>
                      setGoal(id, { targetFitness: e.target.value })
                    }
                  />
                </label>
                {note(id, "targetFitness")}
              </>
            ) : (
              <>
                <label className="field__label">
                  Starts
                  <input
                    type="date"
                    name="goalStart"
                    {...attrs(id, "start")}
                    className="field__control"
                    value={g.start}
                    onChange={(e) => setGoal(id, { start: e.target.value })}
                  />
                </label>
                {note(id, "start")}
                <label className="field__label">
                  Ends
                  <input
                    type="date"
                    name="goalEnd"
                    {...attrs(id, "end")}
                    className="field__control"
                    value={g.end}
                    onChange={(e) => setGoal(id, { end: e.target.value })}
                  />
                </label>
                {note(id, "end")}
              </>
            )}
          </fieldset>
        );
      })}
      <div className="form-actions">
        {present.map((k) => (
          <Button key={k} onClick={() => add(k)}>
            {addLabels[k]}
          </Button>
        ))}
      </div>
      <div className="form-actions">
        <Button
          variant="primary"
          onClick={() => {
            setError(false);
            const found: Record<number, SeasonGoalMistakes> = {};
            for (const r of rows) {
              const m = seasonGoalMistakes(r.form);
              if (Object.keys(m).length > 0) found[r.id] = m;
            }
            setMistakes(found);
            if (Object.keys(found).length > 0) {
              setFocusTick((n) => n + 1);
              return;
            }
            setStep("fitness");
          }}
        >
          Next
        </Button>
        <Button
          onClick={() => {
            setAims(present.map((k) => kindAim[k]));
            setStep("aims");
          }}
        >
          Back
        </Button>
      </div>
    </form>
  );
}
