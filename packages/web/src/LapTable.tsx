import type { LapTableRow } from "@turbo/core";
import { useEffect, useRef } from "react";
import { Button } from "./components.js";
import {
  formatClock,
  heartRateTargetText,
  timeOnTargetText,
} from "./format.js";

const dash = "–";

export function lapName(row: LapTableRow): string {
  const repetition = row.repetition
    ? ` ${row.repetition.index}/${row.repetition.count}`
    : "";
  return `${row.label || "Step"}${repetition}${row.skipped ? " (skipped)" : ""}`;
}

function lapTarget(row: LapTableRow): string {
  if (row.heartRateTarget !== null)
    return heartRateTargetText(row.heartRateTarget);
  return row.targetFromWatts === row.targetToWatts
    ? `${row.targetFromWatts} W`
    : `${row.targetFromWatts}–${row.targetToWatts} W`;
}

export function lapDescription(
  row: LapTableRow,
  heartRateZone: number | null = null,
  currentBpm: number | null = null,
): string {
  if (row.heartRateTarget !== null) {
    const zone = heartRateZone === null ? "" : ` · Z${heartRateZone} HR`;
    return `Target ${currentBpm ?? row.heartRateTarget.finalBpm} bpm${zone}`;
  }
  const same = row.targetFromWatts === row.targetToWatts;
  const percent = same
    ? `${row.targetFromPercent}%`
    : `${row.targetFromPercent}–${row.targetToPercent}%`;
  return `${same ? "" : "Ramp "}${lapTarget(row)} · ${percent} FTP`;
}

function durationShown(row: LapTableRow, timeLeft: string | null): string {
  if (row.status === "current" && timeLeft !== null) return timeLeft;
  if (row.status === "completed" && row.elapsedSeconds !== null)
    return formatClock(row.elapsedSeconds);
  return formatClock(row.durationSeconds);
}

export interface LapsCardProps {
  readonly rows: readonly LapTableRow[];
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly timeLeft: string | null;
}

export function LapsCard({ rows, open, onToggle, timeLeft }: LapsCardProps) {
  const currentRef = useRef<HTMLTableRowElement>(null);
  const current = rows.find((r) => r.status === "current") ?? null;
  const currentIndex = current?.stepIndex ?? null;
  const count = rows.length;

  useEffect(() => {
    if (open && currentIndex !== null)
      currentRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [open, currentIndex]);

  return (
    <section className="ride-card laps" aria-label="Laps">
      <div className="laps__head">
        <div>
          <h3 className="laps__title">Laps</h3>
          <p className="laps__count">
            {count} {count === 1 ? "Lap" : "Laps"}
          </p>
        </div>
        <Button compact aria-expanded={open} onClick={onToggle}>
          {open ? "Hide" : `Show ${count} ${count === 1 ? "lap" : "laps"}`}
        </Button>
      </div>
      {open ? (
        <div className="lap-table">
          <table aria-label="Laps">
            <thead>
              <tr>
                <th>#</th>
                <th>Lap</th>
                <th>Duration</th>
                <th>Target</th>
                <th className="lap-num">Avg W</th>
                <th className="lap-num">Avg HR</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isCurrent = row.status === "current";
                const shown = row.status !== "upcoming" && !row.skipped;
                return (
                  <tr
                    key={row.stepIndex}
                    ref={isCurrent ? currentRef : undefined}
                    aria-current={isCurrent ? "step" : undefined}
                    className={
                      isCurrent
                        ? "lap-current"
                        : row.status === "upcoming"
                          ? "lap-upcoming"
                          : undefined
                    }
                  >
                    <td>{row.stepIndex + 1}</td>
                    <td>{lapName(row)}</td>
                    <td>{durationShown(row, timeLeft)}</td>
                    <td>
                      {lapTarget(row)}
                      {shown && row.secondsOnTarget !== null ? (
                        <small className="lap-on-target">
                          {timeOnTargetText(row.secondsOnTarget)}
                        </small>
                      ) : null}
                    </td>
                    <td className="lap-num">
                      {shown && row.averagePower !== null
                        ? Math.round(row.averagePower)
                        : dash}
                    </td>
                    <td className="lap-num">
                      {shown && row.averageHeartRate !== null
                        ? Math.round(row.averageHeartRate)
                        : dash}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="laps__current">
          <b>{current ? lapName(current) : "Cool-down"}</b>
          {timeLeft === null ? null : <span>{timeLeft} left</span>}
        </p>
      )}
    </section>
  );
}
