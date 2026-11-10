// biome-ignore-all lint/a11y/noAutofocus: focus moved deliberately on dialog open
import {
  type Library,
  MAX_FTP,
  MAX_RIDER_WEIGHT,
  MAX_STARTING_LOAD,
  MAX_THRESHOLD_HEART_RATE,
  MIN_FTP,
  MIN_RIDER_WEIGHT,
  MIN_STARTING_LOAD,
  MIN_THRESHOLD_HEART_RATE,
  type RiderEntry,
  type RiderField,
  validateRider,
} from "@turbo/core";
import { useState } from "react";
import { Button, Card } from "./components.js";
import { useBack } from "./confirm.js";
import { Icon } from "./icons.js";

function todayText(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface Field {
  readonly key: RiderField;
  readonly label: string;
  readonly unit?: string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly type?: "date";
}

interface SetupStep {
  readonly title: string;
  readonly hint: string;
  readonly fields: readonly Field[];
}

const STEPS: readonly SetupStep[] = [
  {
    title: "Your FTP",
    hint: "Your functional threshold power in watts. It turns percent-of-FTP Workout Steps into watts. Skip it and the Workout preview stays in percent of FTP.",
    fields: [
      {
        key: "ftp",
        label: "FTP",
        unit: "W",
        min: MIN_FTP,
        max: MAX_FTP,
        step: 1,
      },
    ],
  },
  {
    title: "Your weight",
    hint: "Used to work out Virtual Speed.",
    fields: [
      {
        key: "weight",
        label: "Weight",
        unit: "kg",
        min: MIN_RIDER_WEIGHT,
        max: MAX_RIDER_WEIGHT,
        step: 0.1,
      },
    ],
  },
  {
    title: "Your Threshold Heart Rate",
    hint: "Used to estimate the Load of Outdoor Rides without power. Find it in intervals.icu, TrainingPeaks or Zwift.",
    fields: [
      {
        key: "thresholdHeartRate",
        label: "Threshold Heart Rate",
        unit: "bpm",
        min: MIN_THRESHOLD_HEART_RATE,
        max: MAX_THRESHOLD_HEART_RATE,
        step: 1,
      },
    ],
  },
  {
    title: "Your starting Fitness and Fatigue",
    hint: "Where you were when you began using this app. Find them in intervals.icu (Fitness chart), TrainingPeaks (CTL and ATL) or Zwift. Enter both, or skip to start from zero.",
    fields: [
      {
        key: "startingFitness",
        label: "Fitness",
        min: MIN_STARTING_LOAD,
        max: MAX_STARTING_LOAD,
        step: 0.1,
      },
      {
        key: "startingFatigue",
        label: "Fatigue",
        min: MIN_STARTING_LOAD,
        max: MAX_STARTING_LOAD,
        step: 0.1,
      },
      { key: "startingAsOf", label: "As of", type: "date" },
    ],
  },
];

/**
 * The first-run setup flow: one short step per Rider number, each with a hint,
 * validated by the same rules as Settings, and each skippable. Finishing (or
 * skipping every step) saves the Profile so the flow does not come back.
 * Back goes to the previous step, and leaving the first step skips setup.
 */
export function SetupFlow({
  library,
  onDone,
  embedded = false,
}: {
  library: Library;
  onDone: () => void;
  /** Inside the onboarding popup, which owns Escape (it closes and saves nothing). */
  embedded?: boolean;
}) {
  const [index, setIndex] = useState(0);
  // Running setup again starts from what is saved, so skipping a step keeps its value.
  const baseline = (): Required<RiderEntry> => {
    const saved = !library.needsSetup;
    return {
      ftp: library.ftp === null ? "" : String(library.ftp),
      weight: saved ? String(library.riderWeight) : "",
      thresholdHeartRate:
        library.thresholdHeartRate === null
          ? ""
          : String(library.thresholdHeartRate),
      startingFitness: library.startingForm
        ? String(library.startingForm.fitness)
        : "",
      startingFatigue: library.startingForm
        ? String(library.startingForm.fatigue)
        : "",
      startingAsOf: library.startingForm?.asOf ?? todayText(),
    };
  };
  const [entry, setEntry] = useState<Required<RiderEntry>>(baseline);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const step = STEPS[index] as SetupStep;
  const last = index === STEPS.length - 1;

  const finish = async (final: Required<RiderEntry>) => {
    const result = await library.completeSetup(final, todayText());
    if (result.ok) onDone();
    else setErrors(result.errors.map((e) => e.message));
  };

  const advance = (final: Required<RiderEntry>) => {
    setErrors([]);
    if (last) void finish(final);
    else setIndex(index + 1);
  };

  const next = () => {
    const only: Record<string, string> = {};
    for (const f of step.fields) only[f.key] = entry[f.key];
    const result = validateRider(only, todayText());
    if (!result.ok) return setErrors(result.errors.map((e) => e.message));
    advance(entry);
  };

  const skip = () => {
    const kept = { ...entry };
    const original = baseline();
    for (const f of step.fields) kept[f.key] = original[f.key];
    setEntry(kept);
    advance(kept);
  };

  const skipAll = () => void finish(baseline());
  useBack(() => (index === 0 ? skipAll() : setIndex(index - 1)), !embedded);

  const body = (
    <>
      <p className="muted setup__progress">
        Step {index + 1} of {STEPS.length}
      </p>
      <h2 className="setup__title">{step.title}</h2>
      <p className="note">{step.hint}</p>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          next();
        }}
      >
        {step.fields.map((f, i) => (
          <div key={f.key} className="field">
            <label className="field__label">
              {f.label}
              <span className="field__control">
                <input
                  autoFocus={i === 0}
                  type={f.type ?? "number"}
                  min={f.min}
                  max={f.type === "date" ? todayText() : f.max}
                  step={f.step}
                  value={entry[f.key]}
                  onChange={(e) => {
                    setEntry({ ...entry, [f.key]: e.target.value });
                    setErrors([]);
                  }}
                  className={
                    f.type === "date"
                      ? "input--large"
                      : "input--short input--large"
                  }
                />
                {f.unit ? ` ${f.unit}` : ""}
              </span>
            </label>
          </div>
        ))}
        {errors.map((m) => (
          <p key={m} role="alert" className="msg--error field__message">
            {m}
          </p>
        ))}
        <div className="form-actions">
          {index > 0 ? (
            <Button onClick={() => setIndex(index - 1)}>
              <Icon name="back" /> Back
            </Button>
          ) : null}
          <Button variant="primary" type="submit">
            {last ? "Finish" : "Next"}
          </Button>
          <Button onClick={skip}>Skip</Button>
          {index === 0 ? (
            <Button onClick={skipAll}>Skip everything</Button>
          ) : null}
        </div>
      </form>
    </>
  );
  return embedded ? (
    <section aria-label="First-run setup" className="setup">
      {body}
    </section>
  ) : (
    <Card as="section" aria-label="First-run setup" className="setup">
      {body}
    </Card>
  );
}
