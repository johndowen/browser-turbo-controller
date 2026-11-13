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
  type RiderError,
  type RiderField,
} from "@turbo/core";
import { type FormEvent, useState } from "react";
import { Button } from "./components.js";

function todayText(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The Rider section of Settings: FTP, weight, Threshold Heart Rate and starting Fitness and Fatigue, with one Save. */
export function RiderForm({
  library,
  onChange,
}: {
  library: Library;
  onChange: () => void;
}) {
  const [entry, setEntry] = useState<Required<RiderEntry>>(() => ({
    ftp: library.ftp === null ? "" : String(library.ftp),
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
  }));
  const [errors, setErrors] = useState<readonly RiderError[]>([]);
  const [saved, setSaved] = useState(false);

  const set = (field: RiderField) => (e: { target: { value: string } }) => {
    setEntry({ ...entry, [field]: e.target.value });
    setSaved(false);
  };
  const messages = (field: RiderField) =>
    errors
      .filter((e) => e.field === field)
      .map((e) => (
        <p key={e.message} role="alert" className="msg--error field__message">
          {e.message}
        </p>
      ));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await library.setRider(entry, todayText());
    setErrors(result.ok ? [] : result.errors);
    setSaved(result.ok);
    if (result.ok) onChange();
  };

  return (
    <form onSubmit={submit} aria-label="Rider profile" className="form-stack">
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
      <div className="form-actions">
        <Button type="submit" variant="primary">
          Save
        </Button>
        {saved ? (
          <span role="status" className="msg--ok">
            Saved
          </span>
        ) : null}
      </div>
    </form>
  );
}
