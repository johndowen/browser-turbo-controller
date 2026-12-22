import type { RideSyncState } from "@turbo/core";
import { syncChipText } from "./RideHistory.js";
import "./syncDot.css";

const colour = (s: RideSyncState) =>
  s.kind === "saved" ? "green" : s.kind === "refused" ? "red" : "amber";

export function SyncDot({ state }: { state: RideSyncState }) {
  return (
    <span
      className="sync-dot"
      data-sync-dot={colour(state)}
      title={syncChipText(state)}
    >
      <span className="visually-hidden">{syncChipText(state)}</span>
    </span>
  );
}
