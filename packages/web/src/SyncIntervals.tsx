import {
  type ActivityOutcome,
  type CancelToken,
  type DateRange,
  intervalsIcuActivitySource,
  isLargeSyncRange,
  type Library,
  type RideFileStore,
  type SyncProgress,
  type SyncRangeOption,
  type SyncResult,
  syncIntervalsIcu,
  syncRangeFor,
} from "@turbo/core";
import { useRef, useState } from "react";
import { getFromIntervals } from "./storage.js";

const source = intervalsIcuActivitySource(getFromIntervals);
const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

const RANGE_OPTIONS: readonly (readonly [SyncRangeOption, string])[] = [
  ["6-weeks", "6 weeks"],
  ["this-season", "This season"],
  ["since-start", "Since start"],
];

const outcomeText = (a: ActivityOutcome) => {
  switch (a.status) {
    case "imported":
      return "Imported";
    case "duplicate":
    case "recorded":
      return `Skipped. ${a.message}`;
    case "no-file":
      return `No file. ${a.message}`;
    case "failed":
      return `Failed. ${a.message}`;
  }
};

const endText = (r: Extract<SyncResult, { ok: true }>) => {
  if (r.end === "stopped" && r.stopped)
    return `Sync stopped. ${r.stopped.message}`;
  if (r.end === "cancelled")
    return "Sync cancelled. Nothing further was saved.";
  return r.activities.length === 0
    ? "Sync complete. No activities in that range."
    : "Sync complete.";
};

/** Sync from intervals.icu on the Calendar: date range, progress, cancel and a per-activity result list. Manual only. */
export function SyncIntervals({
  rideFiles,
  library,
  onSynced,
  onOpenSettings,
}: {
  rideFiles: RideFileStore;
  library: Library;
  onSynced: () => void;
  onOpenSettings: () => void;
}) {
  const credentials = library.intervalsCredentials;
  const [option, setOption] = useState<SyncRangeOption | null>("6-weeks");
  const [range, setRange] = useState<DateRange>(() =>
    syncRangeFor("6-weeks", Date.now()),
  );
  const choose = (o: SyncRangeOption) => {
    setOption(o);
    setRange(syncRangeFor(o, Date.now()));
  };
  const edit = (r: DateRange) => {
    setOption(null);
    setRange(r);
  };
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const cancel = useRef<{ cancelled: boolean }>({ cancelled: false });

  if (!credentials) {
    return (
      <p className="calendar-sync-missing">
        To sync from intervals.icu, add your athlete ID and API key in Settings
        under Integrations.{" "}
        <button type="button" onClick={onOpenSettings}>
          Open Settings
        </button>
      </p>
    );
  }

  const sync = async () => {
    const token: CancelToken & { cancelled: boolean } = { cancelled: false };
    cancel.current = token;
    setRunning(true);
    setResult(null);
    setProgress(null);
    try {
      setResult(
        await syncIntervalsIcu(
          range,
          credentials,
          source,
          { ftp: library.ftp, thresholdHeartRate: library.thresholdHeartRate },
          rideFiles,
          { cancel: token, onProgress: setProgress },
        ),
      );
      onSynced();
    } catch (e) {
      setResult({ ok: false, reason: "network", message: errorMessage(e) });
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="calendar-sync" aria-label="Sync from intervals.icu">
      <div
        className="calendar-sync-options"
        role="radiogroup"
        aria-label="Date range"
      >
        {RANGE_OPTIONS.map(([o, label]) => (
          <label key={o} className="calendar-sync-option">
            <input
              type="radio"
              name="sync-range"
              checked={option === o}
              disabled={running}
              onChange={() => choose(o)}
            />{" "}
            {label}
          </label>
        ))}
      </div>
      <div className="calendar-sync-controls">
        <label>
          From{" "}
          <input
            type="date"
            value={range.from}
            max={range.to}
            disabled={running}
            onChange={(e) => edit({ ...range, from: e.target.value })}
          />
        </label>
        <label>
          To{" "}
          <input
            type="date"
            value={range.to}
            min={range.from}
            disabled={running}
            onChange={(e) => edit({ ...range, to: e.target.value })}
          />
        </label>
        <button
          type="button"
          disabled={
            running || !range.from || !range.to || range.from > range.to
          }
          onClick={() => void sync()}
        >
          {running ? "Syncing…" : "Sync from intervals.icu"}
        </button>
        {running ? (
          <button
            type="button"
            onClick={() => (cancel.current.cancelled = true)}
          >
            Cancel
          </button>
        ) : null}
      </div>
      {isLargeSyncRange(range) ? (
        <p className="calendar-sync-note">
          This is a large range and may take a while. You can stop the sync and
          run it again; rides already in the app are skipped, so nothing is
          duplicated.
        </p>
      ) : null}
      {running ? (
        <p role="status">
          {progress
            ? `Dealt with ${progress.done} of ${progress.total} activities…`
            : "Listing activities…"}
        </p>
      ) : null}
      {result && !result.ok ? <p role="alert">{result.message}</p> : null}
      {result?.ok ? (
        <>
          <p role="status">{endText(result)}</p>
          <ul className="calendar-import-results" aria-label="Sync results">
            {result.activities.map((a) => (
              <li key={a.id} role={a.status === "failed" ? "alert" : undefined}>
                <b>{a.name}</b>: {outcomeText(a)}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
