import type { RideSummary } from "@turbo/core";
import { formatDuration } from "./format.js";

export const num = (v: number | null) =>
  v === null ? "–" : String(Math.round(v));
export const km = (m: number | null) =>
  m === null ? "–" : `${(m / 1000).toFixed(1)} km`;

export function RideNumbers({ ride: r }: { ride: RideSummary }) {
  return (
    <dl className="card__facts ride-card-numbers">
      {r.outdoor ? (
        <div>
          <dt>Distance</dt>
          <dd>{km(r.distanceMeters)}</dd>
        </div>
      ) : null}
      <div>
        <dt>Time</dt>
        <dd>{formatDuration(r.durationSeconds)}</dd>
      </div>
      {r.outdoor ? null : (
        <div>
          <dt>Avg power</dt>
          <dd>{r.averagePower === null ? "–" : `${num(r.averagePower)} W`}</dd>
        </div>
      )}
      <div>
        <dt>Load</dt>
        <dd>{r.loadSource === "none" ? "–" : num(r.load)}</dd>
      </div>
    </dl>
  );
}
