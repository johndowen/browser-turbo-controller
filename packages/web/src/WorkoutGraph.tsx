import { useState, type MouseEvent } from "react";
import { ZONES, zoneOf, type Plan, type PlannedStep, type RideSample, type Target } from "@turbo/core";
import { formatClock } from "./format.js";

const W = 760;
const H = 200;
const PAD_LEFT = 40;
const PAD_RIGHT = 8;
const PAD_TOP = 8;
const PAD_BOTTOM = 20;
const GRAPH_W = W - PAD_LEFT - PAD_RIGHT;
const GRAPH_H = H - PAD_TOP - PAD_BOTTOM;

export function targetText(target: Target): string {
  return target.kind === "ramp"
    ? `ramp ${target.from}-${target.to}${target.unit}`
    : `${target.value}${target.unit}`;
}

export function stepName(step: PlannedStep): string {
  const repetition = step.repetition ? ` ${step.repetition.index}/${step.repetition.count}` : "";
  return `${step.label || "Step"}${repetition}: ${targetText(step.target)}`;
}

/** What has been ridden so far, drawn over the plan. */
export interface RideOverlay {
  readonly samples: readonly RideSample[];
  /** Workout time reached, including cool-down. */
  readonly playhead: number;
}

function polyline(samples: readonly RideSample[], value: (s: RideSample) => number, x: (t: number) => number, y: (p: number) => number) {
  let d = "";
  let previous: number | null = null;
  for (const s of samples) {
    const command = previous === s.workoutSecond - 1 ? "L" : "M";
    d += `${command}${x(s.workoutSecond + 0.5).toFixed(2)} ${y(value(s)).toFixed(2)}`;
    previous = s.workoutSecond;
  }
  return d;
}

/**
 * Hand-rolled SVG graph of a planned Workout, plotted in percent of FTP with
 * one colour per Zone and the FTP line at 100%. Hovering shows the time,
 * planned watts (when an FTP is set), percent of FTP, Zone and Step. With a
 * Ride overlay the plan is faint, recorded power and the target are drawn over
 * it, and the readout adds the recorded power and heart rate.
 */
export function WorkoutGraph({
  plan,
  percent,
  ftp,
  ride,
}: {
  plan: Plan;
  percent: readonly number[];
  ftp: number | null;
  ride?: RideOverlay;
}) {
  const [hover, setHover] = useState<{ second: number; left: number; top: number } | null>(null);
  const planned = plan.durationSeconds;
  const lastSample = ride?.samples[ride.samples.length - 1];
  const total = Math.max(planned, ride ? ride.playhead : 0, lastSample ? lastSample.workoutSecond + 1 : 0);
  if (total === 0) return null;

  const toPercent = (watts: number) => (ftp ? (watts / ftp) * 100 : 0);
  const peak = Math.max(125, ...percent, ...(ride && ftp ? ride.samples.map((s) => toPercent(s.power)) : []));
  const max = Math.ceil(peak / 25) * 25;
  const x = (t: number) => PAD_LEFT + (t / total) * GRAPH_W;
  const y = (p: number) => PAD_TOP + GRAPH_H - (p / max) * GRAPH_H;
  const dx = GRAPH_W / total;

  const paths = ZONES.map(() => "");
  percent.forEach((p, t) => {
    const z = zoneOf(p);
    paths[z] += `M${x(t).toFixed(2)} ${y(p).toFixed(2)}h${(dx + 0.3).toFixed(3)}V${y(0).toFixed(2)}h-${(dx + 0.3).toFixed(3)}z`;
  });

  const gridLines: number[] = [];
  for (let g = 0; g <= max; g += 25) gridLines.push(g);
  const ticks = Array.from({ length: 7 }, (_, k) => (total * k) / 6);

  const sampleAt = new Map(ride?.samples.map((s) => [s.workoutSecond, s]));

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const viewX = ((e.clientX - box.left) / box.width) * W;
    const second = Math.floor(((viewX - PAD_LEFT) / GRAPH_W) * total);
    if (second < 0 || second >= total) setHover(null);
    else setHover({ second, left: e.clientX - box.left, top: e.clientY - box.top });
  };

  let readout = null;
  if (hover) {
    const p = percent[hover.second];
    const stepIndex = plan.stepAt[hover.second];
    const step = stepIndex === undefined ? undefined : plan.steps[stepIndex];
    const zone = p === undefined ? undefined : ZONES[zoneOf(p)]!;
    const watts = ftp === null || p === undefined ? "" : `${Math.round((p * ftp) / 100)} W, `;
    const sample = sampleAt.get(hover.second);
    readout = (
      <div role="tooltip" style={{ ...tipStyle, left: hover.left + 14, top: Math.max(0, hover.top - 56) }}>
        <b>{formatClock(hover.second)}</b>{" "}
        {p === undefined || !zone ? (
          "Cool-down"
        ) : (
          <>
            planned {watts}
            {Math.round(p)}% FTP, {zone.id} {zone.name}
          </>
        )}
        {step ? (
          <>
            <br />
            {stepName(step)}
          </>
        ) : null}
        {sample ? (
          <>
            <br />
            ridden {sample.power} W (target {sample.target} W), heart rate{" "}
            {sample.heartRate === null ? "-" : `${sample.heartRate} bpm`}
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Workout graph" style={svgStyle}>
        {gridLines.map((g) => (
          <g key={g}>
            <line x1={PAD_LEFT} x2={W - PAD_RIGHT} y1={y(g)} y2={y(g)} stroke="#e5e7eb" />
            <text x={PAD_LEFT - 4} y={y(g) + 4} fontSize={10} textAnchor="end" fill="#888">
              {ftp === null ? `${g}%` : Math.round((g * ftp) / 100)}
            </text>
          </g>
        ))}
        {paths.map((d, z) => (d ? <path key={z} d={d} fill={ZONES[z]!.colour} opacity={ride ? 0.3 : 0.9} /> : null))}
        {ride && ftp ? (
          <>
            <path d={polyline(ride.samples, (s) => toPercent(s.target), x, y)} fill="none" stroke="#2563eb" strokeDasharray="4 2" />
            <path d={polyline(ride.samples, (s) => toPercent(s.power), x, y)} fill="none" stroke="#111" strokeWidth={1.2} />
            <line x1={x(ride.playhead)} x2={x(ride.playhead)} y1={PAD_TOP} y2={PAD_TOP + GRAPH_H} stroke="#2563eb" />
          </>
        ) : null}
        <line x1={PAD_LEFT} x2={W - PAD_RIGHT} y1={y(100)} y2={y(100)} stroke="#555" strokeDasharray="4 3" />
        <text x={W - PAD_RIGHT - 2} y={y(100) - 3} fontSize={10} textAnchor="end" fill="#555">
          {ftp === null ? "FTP" : `FTP ${ftp} W`}
        </text>
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - 5} fontSize={10} textAnchor="middle" fill="#888">
            {formatClock(t)}
          </text>
        ))}
        {hover ? (
          <line
            x1={x(hover.second + 0.5)}
            x2={x(hover.second + 0.5)}
            y1={PAD_TOP}
            y2={PAD_TOP + GRAPH_H}
            stroke="#111"
          />
        ) : null}
      </svg>
      {readout}
    </div>
  );
}

const svgStyle = {
  width: "100%",
  height: "auto",
  display: "block",
  background: "#fbfbfa",
  border: "1px solid #e2e4e8",
  borderRadius: 4,
  cursor: "crosshair",
} as const;

const tipStyle = {
  position: "absolute",
  pointerEvents: "none",
  background: "#12151c",
  color: "#fff",
  fontSize: 12,
  lineHeight: 1.4,
  padding: "6px 9px",
  borderRadius: 4,
  whiteSpace: "nowrap",
  zIndex: 5,
} as const;
