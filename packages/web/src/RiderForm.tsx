import { useState, type FormEvent } from "react";
import {
  MAX_FTP,
  MAX_RIDER_WEIGHT,
  MAX_STARTING_LOAD,
  MAX_THRESHOLD_HEART_RATE,
  MIN_FTP,
  MIN_RIDER_WEIGHT,
  MIN_STARTING_LOAD,
  MIN_THRESHOLD_HEART_RATE,
  type Library,
  type RiderEntry,
  type RiderError,
  type RiderField,
} from "@turbo/core";

const note = { color: "#666", fontSize: 13, margin: "2px 0 8px" } as const;
const row = { margin: "6px 0" } as const;

function todayText(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The Rider section of Settings: FTP, weight, Threshold Heart Rate and starting Fitness and Fatigue, with one Save. */
export function RiderForm({ library, onChange }: { library: Library; onChange: () => void }) {
  const [entry, setEntry] = useState<Required<RiderEntry>>(() => ({
    ftp: library.ftp === null ? "" : String(library.ftp),
    weight: String(library.riderWeight),
    thresholdHeartRate: library.thresholdHeartRate === null ? "" : String(library.thresholdHeartRate),
    startingFitness: library.startingForm ? String(library.startingForm.fitness) : "",
    startingFatigue: library.startingForm ? String(library.startingForm.fatigue) : "",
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
        <span key={e.message} role="alert" style={{ color: "#c0392b" }}>
          {" "}
          {e.message}
        </span>
      ));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await library.setRider(entry, todayText());
    setErrors(result.ok ? [] : result.errors);
    setSaved(result.ok);
    if (result.ok) onChange();
  };

  return (
    <form onSubmit={submit} aria-label="Rider profile">
      {library.ftp === null ? (
        <p style={{ margin: "0 0 6px" }}>Enter your FTP to see Workouts in watts. Until then the preview shows percent of FTP only.</p>
      ) : null}
      <div style={row}>
        <label>
          FTP{" "}
          <input type="number" min={MIN_FTP} max={MAX_FTP} step={1} value={entry.ftp} onChange={set("ftp")} style={{ width: 90 }} /> W
        </label>
        {messages("ftp")}
        <p style={note}>Changing FTP affects future Loads only; Loads already calculated stay as they were.</p>
      </div>
      <div style={row}>
        <label>
          Weight{" "}
          <input type="number" min={MIN_RIDER_WEIGHT} max={MAX_RIDER_WEIGHT} step={0.1} value={entry.weight} onChange={set("weight")} style={{ width: 90 }} /> kg
        </label>
        {messages("weight")}
        <span style={{ color: "#666" }}> Used for Virtual Speed.</span>
      </div>
      <div style={row}>
        <label>
          Threshold Heart Rate{" "}
          <input
            type="number"
            min={MIN_THRESHOLD_HEART_RATE}
            max={MAX_THRESHOLD_HEART_RATE}
            step={1}
            value={entry.thresholdHeartRate}
            onChange={set("thresholdHeartRate")}
            style={{ width: 90 }}
          />{" "}
          bpm
        </label>
        {messages("thresholdHeartRate")}
        <p style={note}>
          Used to estimate the Load of Outdoor Rides without power. Changing it affects future Loads only; Loads already calculated stay as they
          were.
        </p>
      </div>
      <fieldset style={{ margin: "8px 0", padding: "6px 12px" }}>
        <legend>Starting Fitness and Fatigue</legend>
        <p style={note}>
          Where you were when you began using this app. Find them in intervals.icu (Fitness and Fatigue on the Fitness chart), TrainingPeaks (CTL
          and ATL in the Performance Management Chart) or Zwift (your training load figures). Leave both empty to start from zero.
        </p>
        <label>
          Fitness{" "}
          <input
            type="number"
            min={MIN_STARTING_LOAD}
            max={MAX_STARTING_LOAD}
            step={0.1}
            value={entry.startingFitness}
            onChange={set("startingFitness")}
            style={{ width: 80 }}
          />
        </label>
        {messages("startingFitness")}{" "}
        <label>
          Fatigue{" "}
          <input
            type="number"
            min={MIN_STARTING_LOAD}
            max={MAX_STARTING_LOAD}
            step={0.1}
            value={entry.startingFatigue}
            onChange={set("startingFatigue")}
            style={{ width: 80 }}
          />
        </label>
        {messages("startingFatigue")}{" "}
        <label>
          as of <input type="date" max={todayText()} value={entry.startingAsOf} onChange={set("startingAsOf")} />
        </label>
        {messages("startingAsOf")}
      </fieldset>
      <button type="submit">Save</button>
      {saved ? (
        <span role="status" style={{ color: "#2e7d32" }}>
          {" "}
          Saved
        </span>
      ) : null}
    </form>
  );
}
