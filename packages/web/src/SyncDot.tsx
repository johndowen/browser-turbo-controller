import type { RideSyncState } from "@turbo/core";
import "./syncDot.css";

export const syncChipText = (s: RideSyncState | undefined): string => {
  if (s?.kind === "saved") return "saved to your account";
  if (s?.kind === "notSignedIn") return "Not signed in on this device";
  if (s?.kind === "refused") return `Refused: ${s.reason}`;
  return "Waiting to upload";
};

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
