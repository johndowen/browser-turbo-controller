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
import { riderSettings } from "./accountSettings.js";
import { Button, Card } from "./components.js";
import { useBack } from "./confirm.js";
import { Icon } from "./icons.js";
import {
  NEEDS_CONNECTION,
  setupChanges,
  useSetupAccountSaveIfProvided,
} from "./setupAccount.js";

export function todayText(): string {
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
    hint: "Your functional threshold power in watts. Skip it and Workouts stay in percent of FTP.",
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
    hint: "Where you were when you began using this app. Enter both, or skip to start from zero.",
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

export function setupBaseline(library: Library): Required<RiderEntry> {
  const rider = riderSettings(library);
  const saved = !library.needsSetup;
  return {
    birthYear: rider.birthYear === null ? "" : String(rider.birthYear),
    compareWith: rider.compareWith ?? "",
    ftp: rider.ftp === null ? "" : String(rider.ftp),
    wPrime:
      library.profileData.wPrime === undefined
        ? ""
        : String(library.profileData.wPrime),
    weight:
      saved && library.profileData.riderWeight !== undefined
        ? String(rider.riderWeight)
        : "",
    thresholdHeartRate:
      rider.thresholdHeartRate === null ? "" : String(rider.thresholdHeartRate),
    startingFitness: rider.startingForm
      ? String(rider.startingForm.fitness)
      : "",
    startingFatigue: rider.startingForm
      ? String(rider.startingForm.fatigue)
      : "",
    startingAsOf: rider.startingForm?.asOf ?? todayText(),
  };
}

export function SetupFlow({
  library,
  onDone,
  embedded = false,
  draft,
  loadAccount,
}: {
  library: Library;
  onDone: () => void;
  embedded?: boolean;
  draft?: { current: Required<RiderEntry> | null };
  loadAccount?: Parameters<typeof useSetupAccountSaveIfProvided>[0];
}) {
  const sendToAccount = useSetupAccountSaveIfProvided(loadAccount);
  const [index, setIndex] = useState(0);
  const baseline = () => setupBaseline(library);
  const [entry, setEntry] = useState<Required<RiderEntry>>(baseline);
  if (draft) draft.current = entry;
  const [errors, setErrors] = useState<readonly string[]>([]);
  const step = STEPS[index] as SetupStep;
  const last = index === STEPS.length - 1;

  const finish = async (final: Required<RiderEntry>) => {
    const before = baseline();
    const result = await library.completeSetup(final, todayText());
    if (result.ok) {
      const sent = await sendToAccount(
        setupChanges(final, before, todayText()),
      );
      if (sent) onDone();
      else setErrors([NEEDS_CONNECTION]);
    } else setErrors(result.errors.map((e) => e.message));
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
  useBack(
    () =>
      index === 0
        ? void sendToAccount(setupChanges(entry, baseline(), todayText()))
            .then(() => library.keepPartialSetup(entry, todayText()))
            .then(onDone)
        : setIndex(index - 1),
    !embedded,
  );

  const body = (
    <>
      <p className="muted setup__progress">
        Step {index + 1} of {STEPS.length}
      </p>
      <h2 className="setup__title">{step.title}</h2>
      <p className="note">{step.hint}</p>
      <p className="muted">
        Leave any time: the values you have entered are saved.
      </p>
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
