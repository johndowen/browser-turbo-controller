import {
  type ActivityOutcome,
  type CancelToken,
  type DateRange,
  defaultSyncRange,
  intervalsIcuActivitySource,
  type Library,
  type RideFileStore,
  type SyncProgress,
  type SyncResult,
  syncIntervalsIcu,
} from "@turbo/core";
import { useRef, useState } from "react";
import { getFromIntervals } from "./storage.js";

const source = intervalsIcuActivitySource(getFromIntervals);
const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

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
  const [range, setRange] = useState<DateRange>(() =>
    defaultSyncRange(
      library.startingForm
        ? {
            date: library.startingForm.asOf,
            fitness: library.startingForm.fitness,
            fatigue: library.startingForm.fatigue,
          }
        : undefined,
      Date.now(),
    ),
  );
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
      <div className="calendar-sync-controls">
        <label>
          From{" "}
          <input
            type="date"
            value={range.from}
            max={range.to}
            disabled={running}
            onChange={(e) => setRange({ ...range, from: e.target.value })}
          />
        </label>
        <label>
          To{" "}
          <input
            type="date"
            value={range.to}
            min={range.from}
            disabled={running}
            onChange={(e) => setRange({ ...range, to: e.target.value })}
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
