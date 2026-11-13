import type { Plan } from "@turbo/core";
import { formatClock } from "./format.js";

const W = 300;
const H = 80;
const BUCKETS = 100;

/**
 * A small power profile of a Workout: its steps filled in one Zone colour, a dashed FTP line
 * labelled with the Rider's FTP, and the start, middle and end times along the bottom.
 */
export function PowerProfile({
  plan,
  percent,
  ftp,
  colour,
}: {
  plan: Plan;
  percent: readonly number[];
  ftp: number | null;
  colour: string;
}) {
  const total = plan.durationSeconds;
  if (total === 0 || percent.length === 0) return null;
  const top = Math.max(125, ...percent);
  const y = (p: number) => H - (Math.min(p, top) / top) * H;
  const w = W / BUCKETS;
  let d = "";
  for (let i = 0; i < BUCKETS; i++) {
    const from = Math.floor((i * percent.length) / BUCKETS);
    const to = Math.max(
      from + 1,
      Math.floor(((i + 1) * percent.length) / BUCKETS),
    );
    const slice = percent.slice(from, to);
    const p = slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
    d += `M${(i * w).toFixed(2)} ${y(p).toFixed(2)}h${(w + 0.3).toFixed(2)}V${H}h-${(w + 0.3).toFixed(2)}z`;
  }
  return (
    <div className="power-profile">
      <div className="power-profile__plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label="Power profile"
          className="power-profile__svg"
        >
          <path d={d} fill={colour} opacity={0.9} />
          <line
            x1={0}
            x2={W}
            y1={y(100)}
            y2={y(100)}
            className="power-profile__ftp"
          />
        </svg>
        <span className="power-profile__ftp-label">
          {ftp === null ? "FTP" : `FTP ${ftp} W`}
        </span>
      </div>
      <div className="power-profile__times">
        <span>{formatClock(0)}</span>
        <span>{formatClock(total / 2)}</span>
        <span>{formatClock(total)}</span>
      </div>
    </div>
  );
}
