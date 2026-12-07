import {
  type Library,
  MAX_FTP,
  MAX_RIDER_WEIGHT,
  MAX_STARTING_LOAD,
  MAX_THRESHOLD_HEART_RATE,
  MAX_W_PRIME,
  MIN_FTP,
  MIN_RIDER_WEIGHT,
  MIN_STARTING_LOAD,
  MIN_THRESHOLD_HEART_RATE,
  MIN_W_PRIME,
  type RiderEntry,
  type RiderError,
  type RiderField,
  validateRider,
} from "@turbo/core";
import { useRef, useState } from "react";

function todayText(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function savedEntry(library: Library): Required<RiderEntry> {
  return {
    ftp: library.ftp === null ? "" : String(library.ftp),
    wPrime: library.wPrime.toFixed(1),
    weight: String(library.riderWeight),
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
}

export function RiderForm({
  library,
  onChange,
}: {
  library: Library;
  onChange: () => void;
}) {
  const [entry, setEntry] = useState(() => savedEntry(library));
  const [errors, setErrors] = useState<readonly RiderError[]>([]);
  const [saved, setSaved] = useState(false);
  const latest = useRef(0);

  const apply = async (next: Required<RiderEntry>) => {
    const turn = ++latest.current;
    const checked = validateRider(next, todayText());
    const bad = new Set<RiderField>(
      checked.ok ? [] : checked.errors.map((e) => e.field),
    );
    const notApplied: RiderError[] = checked.ok ? [] : [...checked.errors];
    const base = savedEntry(library);
    for (const field of ["weight", "thresholdHeartRate"] as const) {
      if (next[field].trim() === "" && base[field] !== "" && !bad.has(field)) {
        bad.add(field);
        notApplied.push({
          field,
          message: "Empty, so the saved value is kept",
        });
      }
    }
    const group = [
      "startingFitness",
      "startingFatigue",
      "startingAsOf",
    ] as const;
    const groupBad = group.some((f) => bad.has(f));
    const pick = (f: RiderField): string =>
      bad.has(f) || (groupBad && group.some((g) => g === f))
        ? base[f]
        : next[f];
    const send: Required<RiderEntry> = {
      ftp: pick("ftp"),
      wPrime: pick("wPrime"),
      weight: pick("weight"),
      thresholdHeartRate: pick("thresholdHeartRate"),
      startingFitness: pick("startingFitness"),
      startingFatigue: pick("startingFatigue"),
      startingAsOf: pick("startingAsOf"),
    };
    const result = await library.setRider(send, todayText());
    if (turn !== latest.current) return;
    if (result.ok) onChange();
    setErrors(notApplied);
    setSaved(result.ok && notApplied.length === 0);
  };

  const set = (field: RiderField) => (e: { target: { value: string } }) => {
    const next = { ...entry, [field]: e.target.value };
    setEntry(next);
    setSaved(false);
    void apply(next);
  };
  const messages = (field: RiderField) =>
    errors
      .filter((e) => e.field === field)
      .map((e) => (
        <p key={e.message} role="alert" className="msg--error field__message">
          Not applied yet: {e.message}
        </p>
      ));

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      aria-label="Rider profile"
      className="form-stack"
    >
      <div className="field">
        <label className="field__label">
          FTP
          <span className="field__control">
            <input
              type="number"
              min={MIN_FTP}
              max={MAX_FTP}
              step={1}
              value={entry.ftp}
              onChange={set("ftp")}
              className="input--short"
            />{" "}
            W
          </span>
        </label>
        {messages("ftp")}
        <p className="note">
          Changing FTP affects future Loads only; Loads already calculated stay
          as they were.
        </p>
      </div>
      <div className="field">
        <label className="field__label">
          W′
          <span className="field__control">
            <input
              type="number"
              min={MIN_W_PRIME}
              max={MAX_W_PRIME}
              step={0.1}
              value={entry.wPrime}
              onChange={set("wPrime")}
              className="input--short"
            />{" "}
            kJ
          </span>
        </label>
        {messages("wPrime")}
        <p className="note">
          Your anaerobic reserve above FTP. Drawn as W′ balance on the live
          chart.
        </p>
      </div>
      <div className="field">
        <label className="field__label">
          Weight
          <span className="field__control">
            <input
              type="number"
              min={MIN_RIDER_WEIGHT}
              max={MAX_RIDER_WEIGHT}
              step={0.1}
              value={entry.weight}
              onChange={set("weight")}
              className="input--short"
            />{" "}
            kg
          </span>
        </label>
        {messages("weight")}
        <p className="note">Used for Virtual Speed.</p>
      </div>
      <div className="field">
        <label className="field__label">
          Threshold Heart Rate
          <span className="field__control">
            <input
              type="number"
              min={MIN_THRESHOLD_HEART_RATE}
              max={MAX_THRESHOLD_HEART_RATE}
              step={1}
              value={entry.thresholdHeartRate}
              onChange={set("thresholdHeartRate")}
              className="input--short"
            />{" "}
            bpm
          </span>
        </label>
        {messages("thresholdHeartRate")}
        <p className="note">
          Used to estimate the Load of Outdoor Rides without power. Changing it
          affects future Loads only; Loads already calculated stay as they were.
        </p>
      </div>
      <fieldset className="field-group">
        <legend>Starting Fitness and Fatigue</legend>
        <p className="note">
          Where you were when you began using this app. Find them in
          intervals.icu (Fitness and Fatigue on the Fitness chart),
          TrainingPeaks (CTL and ATL in the Performance Management Chart) or
          Zwift (your training load figures). Leave both empty to start from
          zero.
        </p>
        <div className="field">
          <label className="field__label">
            Fitness
            <span className="field__control">
              <input
                type="number"
                min={MIN_STARTING_LOAD}
                max={MAX_STARTING_LOAD}
                step={0.1}
                value={entry.startingFitness}
                onChange={set("startingFitness")}
                className="input--narrow"
              />
            </span>
          </label>
          {messages("startingFitness")}
        </div>
        <div className="field">
          <label className="field__label">
            Fatigue
            <span className="field__control">
              <input
                type="number"
                min={MIN_STARTING_LOAD}
                max={MAX_STARTING_LOAD}
                step={0.1}
                value={entry.startingFatigue}
                onChange={set("startingFatigue")}
                className="input--narrow"
              />
            </span>
          </label>
          {messages("startingFatigue")}
        </div>
        <div className="field">
          <label className="field__label">
            As of
            <span className="field__control">
              <input
                type="date"
                max={todayText()}
                value={entry.startingAsOf}
                onChange={set("startingAsOf")}
              />
            </span>
          </label>
          {messages("startingAsOf")}
        </div>
      </fieldset>
      {saved ? (
        <p role="status" className="msg--ok">
          Saved
        </p>
      ) : null}
    </form>
  );
}
