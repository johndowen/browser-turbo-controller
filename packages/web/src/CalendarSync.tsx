import { Button } from "./components.js";
import type { SyncStatus, SyncStatuses } from "./syncStatus.js";

export type CalendarSyncState =
  | { phase: "never" }
  | { phase: "syncing" }
  | { phase: "synced"; at: number }
  | { phase: "failed"; reason: string };

export function calendarSyncState(s: SyncStatuses): CalendarSyncState {
  const list: SyncStatus[] = [s.rides, s.imported];
  if (list.some((x) => x.phase === "syncing")) return { phase: "syncing" };
  const failed = list.find((x) => x.phase === "failed");
  if (failed)
    return {
      phase: "failed",
      reason: failed.error ?? "Something went wrong while syncing.",
    };
  const times: number[] = [];
  for (const x of list) {
    if (x.phase !== "synced" || x.lastSyncedAt === null)
      return { phase: "never" };
    times.push(x.lastSyncedAt);
  }
  return { phase: "synced", at: Math.max(...times) };
}

export function CalendarSync({
  signedIn,
  state,
  onSync,
}: {
  signedIn: boolean;
  state: CalendarSyncState;
  onSync: () => void;
}) {
  if (!signedIn) return null;
  const syncing = state.phase === "syncing";
  const note =
    state.phase === "synced"
      ? `Synced ${new Date(state.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
      : state.phase === "failed"
        ? state.reason
        : null;
  return (
    <div className="calendar-sync-bar">
      <Button
        compact
        className="calendar-sync-bar__button"
        disabled={syncing}
        onClick={onSync}
      >
        {syncing ? "Syncing…" : "Sync"}
      </Button>
      {note ? (
        <span role="status" className="calendar-sync-bar__note">
          {note}
        </span>
      ) : null}
    </div>
  );
}
