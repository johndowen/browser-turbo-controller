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
  type SettingKey,
  SYNCED_SETTINGS,
  validateRider,
} from "@turbo/core";
import { useRef, useState } from "react";
import { riderSettings, type SettingSave } from "./accountSettings.js";
import { Button } from "./components.js";

export interface AccountRider {
  readonly values: Partial<Record<string, unknown>> | undefined;
  readonly saveNote: string | null;
  readonly saveFailure?:
    | { readonly message: string; readonly retry: () => void }
    | null
    | undefined;
  readonly onSave: (key: SettingKey, value: unknown) => void;
  readonly onSaveAsync?:
    | ((key: SettingKey, value: unknown) => Promise<void>)
    | undefined;
  readonly onSaveAll?: ((changes: readonly SettingSave[]) => void) | undefined;
  readonly unsaved?: readonly SettingKey[] | undefined;
}

const isSettingKey = (k: string): k is SettingKey =>
  SYNCED_SETTINGS.some((s) => s === k);

const typed = (value: string): number | null => {
  const n = Number(value);
  return value.trim() !== "" && Number.isFinite(n) ? n : null;
};

function todayText(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const text = (v: unknown, fallback: string): string =>
  typeof v === "number" && Number.isFinite(v) ? String(v) : fallback;

function savedEntry(
  library: Library,
  account?: AccountRider,
): Required<RiderEntry> {
  const held = account?.values ?? {};
  const own = ownEntry(library);
  return {
    ...own,
    ftp: text(held.ftp, own.ftp),
    wPrime:
      typeof held.wPrime === "number" ? held.wPrime.toFixed(1) : own.wPrime,
    weight: text(held.riderWeight, own.weight),
    birthYear: text(held.birthYear, own.birthYear),
    compareWith:
      held.compareWith === "men" || held.compareWith === "women"
        ? held.compareWith
        : own.compareWith,
    thresholdHeartRate: text(held.thresholdHeartRate, own.thresholdHeartRate),
  };
}

function ownEntry(library: Library): Required<RiderEntry> {
  const rider = riderSettings(library);
  return {
    ftp: rider.ftp === null ? "" : String(rider.ftp),
    wPrime: rider.wPrime.toFixed(1),
    weight: rider.weightKg === null ? "" : String(rider.weightKg),
    birthYear: rider.birthYear === null ? "" : String(rider.birthYear),
    compareWith: rider.compareWith ?? "",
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

export function RiderForm({
  library,
  onChange,
  account,
}: {
  library: Library;
  onChange: () => void;
  account?: AccountRider | undefined;
}) {
  const [entry, setEntry] = useState(() => savedEntry(library, account));
  const heldValues = account?.values;
  const [seen, setSeen] = useState(heldValues);
  const [committed, setCommitted] = useState(() =>
    savedEntry(library, account),
  );
  const [baseline, setBaseline] = useState(() => savedEntry(library, account));
  const together = account?.onSaveAll !== undefined;
  if (seen !== heldValues) {
    setSeen(heldValues);
    const fresh = savedEntry(library, account);
    setBaseline(fresh);
    if (!together) setEntry(fresh);
    else {
      const merge = (current: Required<RiderEntry>) => {
        const pick = (f: RiderField) =>
          current[f] === baseline[f] ? fresh[f] : current[f];
        return {
          ftp: pick("ftp"),
          wPrime: pick("wPrime"),
          weight: pick("weight"),
          birthYear: pick("birthYear"),
          compareWith: pick("compareWith"),
          thresholdHeartRate: pick("thresholdHeartRate"),
          startingFitness: pick("startingFitness"),
          startingFatigue: pick("startingFatigue"),
          startingAsOf: pick("startingAsOf"),
        };
      };
      setEntry(merge(entry));
      setCommitted(merge(committed));
    }
  }
  const [errors, setErrors] = useState<readonly RiderError[]>([]);
  const [saved, setSaved] = useState(false);
  const latest = useRef(0);

  const apply = async (next: Required<RiderEntry>) => {
    const turn = ++latest.current;
    if (account?.saveNote) return;
    const checked = validateRider(next, todayText());
    const bad = new Set<RiderField>(
      checked.ok ? [] : checked.errors.map((e) => e.field),
    );
    const notApplied: RiderError[] = checked.ok ? [] : [...checked.errors];
    const base = savedEntry(library, account);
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
      birthYear: pick("birthYear"),
      compareWith: pick("compareWith"),
      thresholdHeartRate: pick("thresholdHeartRate"),
      startingFitness: pick("startingFitness"),
      startingFatigue: pick("startingFatigue"),
      startingAsOf: pick("startingAsOf"),
    };
    const result = await library.setRider(send, todayText());
    if (turn !== latest.current) return;
    if (result.ok) {
      onChange();
      if (account && !account.saveNote) {
        const rider = riderSettings(library);
        const sent: Record<string, unknown> = {
          ftp: typed(send.ftp) ?? rider.ftp,
          wPrime: typed(send.wPrime) ?? rider.wPrime,
          thresholdHeartRate:
            typed(send.thresholdHeartRate) ?? rider.thresholdHeartRate,
          birthYear: typed(send.birthYear) ?? rider.birthYear,
          compareWith: rider.compareWith,
        };
        const weight = typed(send.weight) ?? rider.weightKg;
        if (weight !== null) sent.riderWeight = weight;
        const held = account.values ?? {};
        const fitness = Number(send.startingFitness);
        const fatigue = Number(send.startingFatigue);
        const form =
          send.startingFitness.trim() !== "" &&
          send.startingFatigue.trim() !== "" &&
          Number.isFinite(fitness) &&
          Number.isFinite(fatigue)
            ? { fitness, fatigue, asOf: send.startingAsOf }
            : null;
        if (together && account.onSaveAll) {
          const retry = account.saveFailure ? (account.unsaved ?? []) : [];
          const differs = (fields: readonly RiderField[], key: SettingKey) =>
            fields.some((f) => send[f] !== committed[f]) || retry.includes(key);
          const changes: SettingSave[] = [];
          if (differs(["ftp"], "ftp") && sent.ftp !== null)
            changes.push({ key: "ftp", value: sent.ftp });
          if (differs(["wPrime"], "wPrime"))
            changes.push({ key: "wPrime", value: sent.wPrime });
          if (differs(["weight"], "riderWeight") && weight !== null)
            changes.push({ key: "riderWeight", value: weight });
          if (differs(["thresholdHeartRate"], "thresholdHeartRate"))
            changes.push({
              key: "thresholdHeartRate",
              value: sent.thresholdHeartRate,
            });
          if (differs(["birthYear"], "birthYear"))
            changes.push({ key: "birthYear", value: sent.birthYear });
          if (differs(["compareWith"], "compareWith"))
            changes.push({ key: "compareWith", value: rider.compareWith });
          if (
            form &&
            differs(
              ["startingFitness", "startingFatigue", "startingAsOf"],
              "startingForm",
            )
          )
            changes.push({ key: "startingForm", value: form });
          setCommitted(send);
          if (changes.length > 0) account.onSaveAll(changes);
        } else {
          if (
            form &&
            JSON.stringify(form) !== JSON.stringify(held.startingForm)
          )
            account.onSave("startingForm", form);
          for (const [key, value] of Object.entries(sent))
            if ((value ?? null) !== (held[key] ?? null) && isSettingKey(key))
              account.onSave(key, value);
        }
      }
    }
    setErrors(notApplied);
    setSaved(result.ok && notApplied.length === 0);
  };

  const set = (field: RiderField) => (e: { target: { value: string } }) => {
    const next = { ...entry, [field]: e.target.value };
    setEntry(next);
    setSaved(false);
    if (!together || field === "compareWith") void apply(next);
  };
  const commit = () => void apply(entry);
  const on = (field: RiderField) =>
    together
      ? {
          onChange: set(field),
          onBlur: commit,
          onKeyDown: (e: { key: string }) => {
            if (e.key === "Enter") commit();
          },
        }
      : { onChange: set(field) };
  const accountHasEveryChange =
    !account?.saveFailure && (account?.unsaved ?? []).length === 0;
  const notSaved = (key: SettingKey) =>
    account?.saveFailure && account.unsaved?.includes(key) ? (
      <p role="alert" className="msg--error field__message">
        Not saved
      </p>
    ) : null;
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
      {account?.saveNote ? (
        <p role="status" className="note">
          {account.saveNote}
        </p>
      ) : null}
      {account?.saveFailure ? (
        <>
          <p role="alert" className="msg--error">
            {account.saveFailure.message}
          </p>
          <Button onClick={account.saveFailure.retry}>Try again</Button>
        </>
      ) : null}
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
              {...on("ftp")}
              className="input--short"
            />{" "}
            W
          </span>
        </label>
        {messages("ftp")}
        {notSaved("ftp")}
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
              {...on("wPrime")}
              className="input--short"
            />{" "}
            kJ
          </span>
        </label>
        {messages("wPrime")}
        {notSaved("wPrime")}
        <p className="note">
          Your anaerobic reserve above FTP. The live chart plots its balance.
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
              {...on("weight")}
              className="input--short"
            />{" "}
            kg
          </span>
        </label>
        {messages("weight")}
        {notSaved("riderWeight")}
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
              {...on("thresholdHeartRate")}
              className="input--short"
            />{" "}
            bpm
          </span>
        </label>
        {messages("thresholdHeartRate")}
        {notSaved("thresholdHeartRate")}
        <p className="note">
          Used to estimate the Load of Outdoor Rides without power. Changing it
          affects future Loads only; Loads already calculated stay as they were.
        </p>
      </div>
      <div className="field">
        <label className="field__label">
          Birth year
          <span className="field__control">
            <input
              type="number"
              min={1900}
              max={new Date().getFullYear()}
              step={1}
              value={entry.birthYear}
              {...on("birthYear")}
              className="input--short"
            />
          </span>
        </label>
        {messages("birthYear")}
        {notSaved("birthYear")}
        <p className="note">
          Optional. Used to compare your power with riders your age.
        </p>
      </div>
      <div className="field">
        <fieldset className="field-group">
          <legend>Compare me with</legend>
          {(
            [
              ["", "Not set"],
              ["men", "Men"],
              ["women", "Women"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="radio-option">
              <input
                type="radio"
                name="compareWith"
                value={value}
                checked={entry.compareWith === value}
                onChange={set("compareWith")}
              />{" "}
              {label}
            </label>
          ))}
        </fieldset>
        {messages("compareWith")}
        {notSaved("compareWith")}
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
                {...on("startingFitness")}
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
                {...on("startingFatigue")}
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
                {...on("startingAsOf")}
              />
            </span>
          </label>
          {messages("startingAsOf")}
        </div>
      </fieldset>
      {saved && accountHasEveryChange ? (
        <p role="status" className="msg--ok">
          Saved
        </p>
      ) : null}
    </form>
  );
}
