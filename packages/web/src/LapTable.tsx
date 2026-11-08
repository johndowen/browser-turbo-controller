// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
import { type LapTableRow, lapTable, type RideState } from "@turbo/core";
import { useEffect, useRef } from "react";
import { formatClock } from "./format.js";

const dash = "–";

function targetText(row: LapTableRow): string {
  const same = row.targetFromWatts === row.targetToWatts;
  const watts = same
    ? `${row.targetFromWatts} W`
    : `${row.targetFromWatts}–${row.targetToWatts} W`;
  const percent = same
    ? `${row.targetFromPercent}%`
    : `${row.targetFromPercent}–${row.targetToPercent}%`;
  return `${watts} (${percent} FTP)`;
}

/** Every Lap of the Workout with its target; the table scrolls to keep the current Lap in view. */
export function LapTable({ state }: { state: RideState }) {
  const rows = lapTable(state);
  const currentRef = useRef<HTMLTableRowElement>(null);
  const current = rows.find((r) => r.status === "current")?.stepIndex ?? null;

  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [current]);

  return (
    <div className="lap-table">
      <table>
        <caption>Laps</caption>
        <thead>
          <tr>
            <th>#</th>
            <th>Lap</th>
            <th>Start</th>
            <th>Target</th>
            <th>Avg power</th>
            <th>Avg HR</th>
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
                <td>
                  {row.label || "Step"}
                  {row.repetition
                    ? ` ${row.repetition.index}/${row.repetition.count}`
                    : ""}
                  {row.skipped ? " (skipped)" : ""}
                </td>
                <td>{formatClock(row.startSeconds)}</td>
                <td>{targetText(row)}</td>
                <td>
                  {shown && row.averagePower !== null
                    ? `${Math.round(row.averagePower)} W`
                    : dash}
                </td>
                <td>
                  {shown && row.averageHeartRate !== null
                    ? `${Math.round(row.averageHeartRate)} bpm`
                    : dash}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
