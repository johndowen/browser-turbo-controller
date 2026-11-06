import { useMemo, useState } from "react";
import { ZONES, calculate, parseWorkout, planWorkout } from "@turbo/core";
import { formatDuration } from "./format.js";
import { WorkoutGraph } from "./WorkoutGraph.js";

const EXAMPLE = `Warmup
-10m ramp 30-90%

-2m 68%

Main set 5x
-8m 98%
-4m 55%

Cooldown
-3m ramp 55-30%`;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ border: "1px solid #e2e4e8", borderRadius: 4, padding: "6px 10px" }}>
      <span style={{ display: "block", fontSize: 11, color: "#6b7280", textTransform: "uppercase" }}>{label}</span>
      <b style={{ fontSize: 19 }}>{value}</b>
    </div>
  );
}

/**
 * The Workout editor: as the Rider types, the notation is parsed and previewed.
 * Until an FTP is set the preview is percent-only. Load is shown rounded; how
 * intervals.icu displays it (it appears to truncate) is unverified.
 */
export function WorkoutEditor() {
  const [text, setText] = useState(EXAMPLE);
  const [ftpInput, setFtpInput] = useState("");
  const ftpValue = Number(ftpInput);
  const ftp = ftpInput.trim() !== "" && Number.isFinite(ftpValue) && ftpValue > 0 ? Math.round(ftpValue) : null;

  const parsed = useMemo(() => parseWorkout(text), [text]);
  const plan = useMemo(() => (parsed.ok ? planWorkout(parsed.workout, ftp) : null), [parsed, ftp]);
  // Stats are computed in watts when an FTP is set, otherwise in percent of FTP
  // (FTP = 100), which gives the same Load, IF, Variability and Zone times.
  const stats = useMemo(() => {
    if (!plan) return null;
    if (plan.watts && ftp !== null) return calculate(plan.watts, ftp);
    if (plan.percent) return calculate(plan.percent, 100);
    return null;
  }, [plan, ftp]);

  const power = (value: number) => (ftp === null ? `${Math.round(value)}%` : `${Math.round(value)} W`);

  return (
    <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 340px", minWidth: 280 }}>
        <label htmlFor="workout-text" style={labelStyle}>
          Workout notation
        </label>
        <textarea
          id="workout-text"
          value={text}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          style={{ width: "100%", height: 330, font: "13px/1.5 ui-monospace, Consolas, monospace", padding: 10, boxSizing: "border-box" }}
        />
        <p>
          <label>
            FTP{" "}
            <input
              type="number"
              min={1}
              value={ftpInput}
              placeholder="not set"
              onChange={(e) => setFtpInput(e.target.value)}
              style={{ width: 90 }}
            />{" "}
            W
          </label>
          {ftp === null ? <small style={{ color: "#6b7280" }}> Set your FTP to see watts.</small> : null}
        </p>
        <p>
          <small style={{ color: "#6b7280" }}>
            Steps look like <code>-10m 58%</code>, <code>-10m ramp 30-80%</code> or <code>-3m 250w</code>. A standalone{" "}
            <code>Nx</code> (<code>Sets 10x</code> or just <code>10x</code>) repeats the Steps below it until a blank line
            or the next label.
          </small>
        </p>
      </div>

      <div style={{ flex: "1 1 420px", minWidth: 300 }}>
        {parsed.ok ? (
          <div role="status" style={{ ...boxStyle, background: "#e8f4ec", borderColor: "#bfdcc9", color: "#2e7d4f" }}>
            Valid Workout
          </div>
        ) : (
          <div role="alert" style={{ ...boxStyle, background: "#fdeceb", borderColor: "#f2c4bf", color: "#c0392b" }}>
            <b>Invalid Workout</b>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {parsed.errors.map((e, i) => (
                <li key={i}>
                  Line {e.line}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {plan && !plan.percent ? (
          <p>Duration {formatDuration(plan.durationSeconds)}. Set your FTP to preview a Workout with watts Steps.</p>
        ) : null}

        {plan && plan.percent && stats ? (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, margin: "6px 0 12px" }}>
              <Stat label="Duration" value={formatDuration(stats.durationSeconds)} />
              <Stat label="Load" value={String(Math.round(stats.load))} />
              <Stat label="Intensity (IF)" value={stats.intensityFactor.toFixed(2)} />
              <Stat label="Normalized" value={power(stats.normalizedPower)} />
              <Stat label="Average" value={power(stats.averagePower)} />
              <Stat label="Variability" value={stats.variability.toFixed(2)} />
              {ftp !== null ? (
                <>
                  <Stat label="Work" value={`${Math.round(stats.workKj)} kJ`} />
                  <Stat label="Work above FTP" value={`${Math.round(stats.workAboveFtpKj)} kJ`} />
                </>
              ) : null}
            </div>

            <table aria-label="Time in Zones" style={{ width: "100%", fontSize: 13, borderCollapse: "collapse", marginBottom: 12 }}>
              <tbody>
                {ZONES.map((zone, z) => {
                  const seconds = stats.zoneSeconds[z] ?? 0;
                  const share = (seconds / stats.durationSeconds) * 100;
                  return (
                    <tr key={zone.id}>
                      <th style={{ textAlign: "left", width: 34 }}>{zone.id}</th>
                      <td style={{ width: 120 }}>{zone.name}</td>
                      <td>
                        <div style={{ height: 10, background: "#eee", borderRadius: 2 }}>
                          <div style={{ width: `${share}%`, height: "100%", background: zone.colour, borderRadius: 2 }} />
                        </div>
                      </td>
                      <td style={{ width: 64, textAlign: "right" }}>{formatDuration(seconds)}</td>
                      <td style={{ width: 50, textAlign: "right" }}>{share.toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <WorkoutGraph plan={plan} percent={plan.percent} ftp={ftp} />
          </>
        ) : null}
      </div>
    </div>
  );
}

const labelStyle = {
  fontSize: 12,
  color: "#6b7280",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  display: "block",
  marginBottom: 4,
} as const;

const boxStyle = {
  margin: "0 0 8px",
  padding: "8px 12px",
  border: "1px solid",
  borderRadius: 4,
  fontSize: 13,
} as const;
