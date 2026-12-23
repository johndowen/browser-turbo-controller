import {
  type SeasonAim,
  type SeasonGoalForm,
  type SeasonPlan,
  seasonGoalFormsFor,
  seasonPlanFromGoalForms,
  seasonPlanGoalForms,
  seasonPlanSummary,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";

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
  onSkip: () => void;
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
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  if (step === "aims") {
    return (
      <form className="card season-plan" onSubmit={(e) => e.preventDefault()}>
        <fieldset>
          <legend>What are you training for this season?</legend>
          {aimChoices.map(({ aim, label }) => (
            <label key={aim}>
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
            <p role="alert" ref={alertRef} tabIndex={-1}>
              Choose at least one.
            </p>
          ) : null}
        </fieldset>
        <button
          type="button"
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
        </button>
        <button type="button" onClick={onSkip}>
          Skip
        </button>
      </form>
    );
  }

  if (step === "fitness") {
    return (
      <form className="card season-plan" onSubmit={(e) => e.preventDefault()}>
        <label>
          Fitness to keep all year
          <input
            name="holdFitness"
            inputMode="numeric"
            autoComplete="off"
            value={hold}
            onChange={(e) => setHold(e.target.value)}
          />
        </label>
        {todayText !== "" && hold === todayText ? (
          <p>
            This is your Fitness today. Leave it empty if you don't want one.
          </p>
        ) : null}
        {error ? (
          <p role="alert" ref={alertRef} tabIndex={-1}>
            Check your answers: a Fitness from 1 to 200, and each race, season
            or base needs its name and dates.
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => {
            setError(false);
            setStep(rows.length > 0 ? "goals" : "aims");
          }}
        >
          Back
        </button>
        <button
          type="button"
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
        </button>
      </form>
    );
  }

  if (step === "summary" && plan) {
    return (
      <form className="card season-plan" onSubmit={(e) => e.preventDefault()}>
        <p>{seasonPlanSummary(plan)}</p>
        {error ? (
          <p role="alert" ref={alertRef} tabIndex={-1}>
            Your answer did not reach the account. Try again.
          </p>
        ) : null}
        <button type="button" onClick={() => setStep("fitness")}>
          Back
        </button>
        {onSave ? (
          <button
            type="button"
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
          </button>
        ) : null}
      </form>
    );
  }

  if (step === "saved") {
    return (
      <form className="card season-plan" onSubmit={(e) => e.preventDefault()}>
        <p>You can change this any time in Settings.</p>
        <button type="button" onClick={onDone}>
          Done
        </button>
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
  return (
    <form className="card season-plan" onSubmit={(e) => e.preventDefault()}>
      {rows.map(({ id, form: g }) => {
        const kind = kindOf(g);
        if (!kind) return null;
        return (
          <fieldset key={id}>
            <legend>{legends[kind]}</legend>
            <label>
              Goal name
              <input
                name="goalName"
                autoComplete="off"
                value={g.name}
                onChange={(e) => setGoal(id, { name: e.target.value })}
              />
            </label>
            {kind === "peak" ? (
              <>
                <label>
                  Date
                  <input
                    type="date"
                    name="goalDate"
                    value={g.date}
                    onChange={(e) => setGoal(id, { date: e.target.value })}
                  />
                </label>
                <label>
                  Fitness for the day (optional)
                  <input
                    name="goalTarget"
                    inputMode="numeric"
                    autoComplete="off"
                    value={g.targetFitness}
                    onChange={(e) =>
                      setGoal(id, { targetFitness: e.target.value })
                    }
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  Starts
                  <input
                    type="date"
                    name="goalStart"
                    value={g.start}
                    onChange={(e) => setGoal(id, { start: e.target.value })}
                  />
                </label>
                <label>
                  Ends
                  <input
                    type="date"
                    name="goalEnd"
                    value={g.end}
                    onChange={(e) => setGoal(id, { end: e.target.value })}
                  />
                </label>
              </>
            )}
          </fieldset>
        );
      })}
      {present.map((k) => (
        <button key={k} type="button" onClick={() => add(k)}>
          {addLabels[k]}
        </button>
      ))}
      <button
        type="button"
        onClick={() => {
          setAims(present.map((k) => kindAim[k]));
          setStep("aims");
        }}
      >
        Back
      </button>
      <button
        type="button"
        onClick={() => {
          setError(false);
          setStep("fitness");
        }}
      >
        Next
      </button>
    </form>
  );
}
