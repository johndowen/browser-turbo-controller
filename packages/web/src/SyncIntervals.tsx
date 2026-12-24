import {
  type ActivityOutcome,
  type CancelToken,
  intervalsIcuActivitySource,
  isLargeSyncRange,
  type Library,
  type SyncProgress,
  type SyncRangeOption,
  type SyncResult,
  syncRangeFor,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { useRiderSettings } from "./accountSettings.js";
import { Button, Card, Dialog, FilterBar } from "./components.js";
import { useBack } from "./confirm.js";
import { oneImportAtATime } from "./importGuard.js";
import { BrowserStorageError, getFromIntervals } from "./storage.js";
import { syncNow } from "./syncStatus.js";
import type { RideCommands } from "./waitingRides.js";

const source = intervalsIcuActivitySource(getFromIntervals);
const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

export const syncFailureMessage = (e: unknown) =>
  e instanceof BrowserStorageError
    ? "Could not store the Rides in this browser, so nothing was synced. Close other tabs of this app, reload the page and try again."
    : errorMessage(e);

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

export function NoFtpDialog({
  onConfirm,
  onSetFtp,
  onCancel,
}: {
  onConfirm: () => void;
  onSetFtp: () => void;
  onCancel: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  const opener = useRef(document.activeElement);
  useBack(onCancel);
  useEffect(() => {
    first.current?.focus();
    const before = opener.current;
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);
  return (
    <Dialog label="No FTP set">
      <p className="dialog__message">
        You have not set a power FTP. Confirm you do not know it, and rides will
        take their Load from heart rate instead of power. You can set your FTP
        first.
      </p>
      <div className="dialog__actions">
        <Button ref={first} variant="primary" onClick={onSetFtp}>
          Set my FTP first
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
        <Button onClick={onConfirm}>I do not know my FTP</Button>
      </div>
    </Dialog>
  );
}

export function SyncIntervals({
  commands,
  library,
  onSynced,
  onOpenSettings,
}: {
  commands: RideCommands;
  library: Library;
  onSynced: () => void;
  onOpenSettings: () => void;
}) {
  const rider = useRiderSettings(library);
  const credentials = library.intervalsCredentials;
  const [option, setOption] = useState<SyncRangeOption>("6-weeks");
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [busy, setBusy] = useState(false);
  const cancel = useRef<{ cancelled: boolean }>({ cancelled: false });

  if (!credentials) {
    return (
      <p className="calendar-sync-missing">
        To sync from intervals.icu, add your athlete ID and API key in Settings
        under Connections.{" "}
        <Button onClick={onOpenSettings}>Open Settings</Button>
      </p>
    );
  }

  const noFtp = !(rider.ftp && rider.ftp > 0);

  const sync = async () => {
    setAsking(false);
    setBusy(false);
    const range = syncRangeFor(option, Date.now());
    const token: CancelToken & { cancelled: boolean } = { cancelled: false };
    cancel.current = token;
    setResult(null);
    setProgress(null);
    try {
      const guarded = await oneImportAtATime(async () => {
        setRunning(true);
        return commands.syncIntervals(
          range,
          credentials,
          source,
          { ftp: rider.ftp, thresholdHeartRate: rider.thresholdHeartRate },
          { cancel: token, onProgress: setProgress },
        );
      });
      if (guarded.kind === "busy") {
        setBusy(true);
      } else {
        setResult(guarded.value);
        onSynced();
        syncNow();
      }
    } catch (e) {
      setResult({
        ok: false,
        reason: "network",
        message: syncFailureMessage(e),
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="calendar-sync" aria-label="Sync from intervals.icu">
      <Card className="calendar-sync-panel">
        <FilterBar
          label="Date range"
          value={option}
          onChange={(o) => {
            if (!running) setOption(o);
          }}
          options={RANGE_OPTIONS.map(([value, label]) => ({
            value,
            label,
            disabled: running,
          }))}
        />
        <div className="calendar-sync-controls">
          <Button
            disabled={running}
            onClick={() => (noFtp ? setAsking(true) : void sync())}
          >
            {running ? "Syncing…" : "Sync from intervals.icu"}
          </Button>
          {running ? (
            <Button onClick={() => (cancel.current.cancelled = true)}>
              Cancel
            </Button>
          ) : null}
        </div>
      </Card>
      {asking ? (
        <NoFtpDialog
          onConfirm={() => void sync()}
          onSetFtp={() => {
            setAsking(false);
            onOpenSettings();
          }}
          onCancel={() => setAsking(false)}
        />
      ) : null}
      {isLargeSyncRange(syncRangeFor(option, Date.now())) ? (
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
      {busy ? (
        <p role="status">Another sync is running. Try again when it ends.</p>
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
