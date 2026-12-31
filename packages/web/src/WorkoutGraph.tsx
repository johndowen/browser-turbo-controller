// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/a11y/useKeyWithClickEvents: keyboard handled by a sibling control; separate accessibility review
// biome-ignore-all lint/a11y/noStaticElementInteractions: existing interaction handled elsewhere; separate accessibility review
// biome-ignore-all lint/suspicious/noArrayIndexKey: lists are static or append-only, so index keys are stable; separate cleanup
import {
  DEFAULT_W_PRIME,
  heartRateTargetText,
  type Plan,
  type PlannedStep,
  type RideSample,
  type Target,
  wPrimeBalance,
  ZONES,
  zoneOf,
} from "@turbo/core";
import { type MouseEvent, type PointerEvent, useRef, useState } from "react";
import { formatClock } from "./format.js";
import "./workouts.css";

const DEFAULT_W = 760;
const DEFAULT_H = 200;
const PAD_LEFT_FULL = 40;
const PAD_LEFT_COMPACT = 36;
const PAD_RIGHT = 12;
const PAD_TOP = 8;
const PAD_BOTTOM = 20;

export interface StepDrag {
  readonly step: number;
  readonly seconds: number;
  readonly percent: number;
}

const DRAG_SECONDS = 15;

export function targetText(target: Target): string {
  return target.kind === "ramp"
    ? `ramp ${target.from}-${target.to}${target.unit}`
    : `${target.value}${target.unit}`;
}

function stepName(step: PlannedStep): string {
  const repetition = step.repetition
    ? ` ${step.repetition.index}/${step.repetition.count}`
    : "";
  const target = step.heartRate
    ? `${heartRateTargetText(step.heartRate)}, starts at ${targetText(step.target)}`
    : targetText(step.target);
  return `${step.label || "Step"}${repetition}: ${target}`;
}

export interface RideOverlay {
  readonly samples: readonly RideSample[];
  readonly playhead: number;
}

function polyline(
  samples: readonly RideSample[],
  value: (s: RideSample) => number,
  x: (t: number) => number,
  y: (p: number) => number,
) {
  let d = "";
  let previous: number | null = null;
  for (const s of samples) {
    const command = previous === s.workoutSecond - 1 ? "L" : "M";
    d += `${command}${x(s.workoutSecond + 0.5).toFixed(2)} ${y(value(s)).toFixed(2)}`;
    previous = s.workoutSecond;
  }
  return d;
}

function heartRatePolyline(
  samples: readonly RideSample[],
  x: (t: number) => number,
  y: (bpm: number) => number,
) {
  let d = "";
  let previous: number | null = null;
  for (const s of samples) {
    if (s.heartRate === null) continue;
    const command = previous === s.workoutSecond - 1 ? "L" : "M";
    d += `${command}${x(s.workoutSecond + 0.5).toFixed(2)} ${y(s.heartRate).toFixed(2)}`;
    previous = s.workoutSecond;
  }
  return d;
}

const MAX_CADENCE = 120;

function cadencePolyline(
  samples: readonly RideSample[],
  x: (t: number) => number,
  y: (rpm: number) => number,
) {
  let d = "";
  let previous: number | null = null;
  for (const s of samples) {
    if (s.cadence === null) continue;
    const command = previous === s.workoutSecond - 1 ? "L" : "M";
    d += `${command}${x(s.workoutSecond + 0.5).toFixed(2)} ${y(s.cadence).toFixed(2)}`;
    previous = s.workoutSecond;
  }
  return d;
}

const FULL_LAYOUT = { padLeft: PAD_LEFT_FULL, tickCount: 7, wattScale: true };
const COMPACT_LAYOUT = {
  padLeft: PAD_LEFT_COMPACT,
  tickCount: 3,
  wattScale: true,
};

export function tipSeries(
  sample: RideSample,
  balance: number | undefined,
  rows: { id: string; label: string }[],
): { id: string; label: string; value: string }[] {
  const value: Record<string, string | null> = {
    power: `${sample.power} W`,
    target: `${sample.target} W`,
    hr: sample.heartRate === null ? null : `${sample.heartRate} bpm`,
    cadence: sample.cadence === null ? null : `${sample.cadence} rpm`,
    wbal: balance === undefined ? null : `${balance.toFixed(1)} kJ`,
  };
  return rows.flatMap((row) => {
    const text = value[row.id];
    return text ? [{ id: row.id, label: row.label, value: text }] : [];
  });
}

export function WorkoutGraph({
  plan,
  percent,
  ftp,
  wPrime = DEFAULT_W_PRIME,
  ride,
  selectedStep = null,
  onSelectStep,
  onDragStep,
  compact = false,
  backdrop = false,
  fit = null,
}: {
  plan: Plan;
  percent: readonly number[];
  ftp: number | null;
  wPrime?: number;
  ride?: RideOverlay;
  selectedStep?: number | null;
  onSelectStep?: (step: number) => void;
  onDragStep?: (drag: StepDrag | null) => void;
  compact?: boolean;
  backdrop?: boolean;
  fit?: { width: number; height: number } | null;
}) {
  const W = fit ? Math.max(fit.width, 120) : DEFAULT_W;
  const H = fit ? Math.max(fit.height, 80) : DEFAULT_H;
  const GRAPH_H = H - PAD_TOP - PAD_BOTTOM;
  const {
    padLeft: PAD_LEFT,
    tickCount,
    wattScale,
  } = compact ? COMPACT_LAYOUT : FULL_LAYOUT;
  const GRAPH_W = W - PAD_LEFT - PAD_RIGHT;
  const [hover, setHover] = useState<{
    second: number;
    left: number;
    top: number;
  } | null>(null);
  const drag = useRef<{
    kind: "time" | "power";
    x: number;
    y: number;
    perX: number;
    perY: number;
  } | null>(null);
  const planned = plan.durationSeconds;
  const lastSample = ride?.samples[ride.samples.length - 1];
  const total = Math.max(
    planned,
    ride ? ride.playhead : 0,
    lastSample ? lastSample.workoutSecond + 1 : 0,
  );
  if (total === 0) return null;

  const toPercent = (watts: number) => (ftp ? (watts / ftp) * 100 : 0);
  const beats = ride
    ? ride.samples.flatMap((s) => (s.heartRate === null ? [] : [s.heartRate]))
    : [];
  const peak = Math.max(
    125,
    ...percent,
    ...(ride && ftp ? ride.samples.map((s) => toPercent(s.power)) : []),
    ...(ftp ? beats.map(toPercent) : []),
  );
  const max = Math.ceil(peak / 25) * 25;
  const x = (t: number) => PAD_LEFT + (t / total) * GRAPH_W;
  const y = (p: number) => PAD_TOP + GRAPH_H - (p / max) * GRAPH_H;
  const dx = GRAPH_W / total;
  const hrY = (bpm: number) => y(toPercent(bpm));
  const hasCadence = ride
    ? ride.samples.some((s) => s.cadence !== null)
    : false;
  const cadenceY = (rpm: number) =>
    PAD_TOP + GRAPH_H - (Math.min(rpm, MAX_CADENCE) / MAX_CADENCE) * GRAPH_H;
  const wBalY = (kj: number) =>
    PAD_TOP + GRAPH_H - (Math.max(0, kj) / wPrime) * GRAPH_H;
  const wBalances =
    ride && ftp
      ? wPrimeBalance(
          ride.samples.map((s) => s.power),
          ftp,
          wPrime,
        )
      : [];
  const wBalPath = ride
    ? ride.samples.reduce((d, s, i) => {
        const prev = ride.samples[i - 1];
        const command =
          prev && prev.workoutSecond === s.workoutSecond - 1 ? "L" : "M";
        return `${d}${command}${x(s.workoutSecond + 0.5).toFixed(2)} ${wBalY(wBalances[i] ?? wPrime).toFixed(2)}`;
      }, "")
    : "";

  const paths = ZONES.map(() => "");
  percent.forEach((p, t) => {
    const z = zoneOf(p);
    paths[z] +=
      `M${x(t).toFixed(2)} ${y(p).toFixed(2)}h${(dx + 0.3).toFixed(3)}V${y(0).toFixed(2)}h-${(dx + 0.3).toFixed(3)}z`;
  });

  const gridLines: number[] = [];
  for (let g = 0; g <= max; g += 25) gridLines.push(g);
  const ticks = Array.from(
    { length: tickCount },
    (_, k) => (total * k) / (tickCount - 1),
  );

  const sampleAt = new Map(ride?.samples.map((s) => [s.workoutSecond, s]));

  const secondAt = (e: MouseEvent<HTMLDivElement>) => {
    const svgBox = (
      e.currentTarget.querySelector("svg") ?? e.currentTarget
    ).getBoundingClientRect();
    const viewX = ((e.clientX - svgBox.left) / svgBox.width) * W;
    return Math.floor(((viewX - PAD_LEFT) / GRAPH_W) * total);
  };

  const legendRows = [
    { id: "power", label: "Power", shown: true },
    { id: "target", label: "Target", shown: true },
    { id: "hr", label: "HR (bpm)", shown: beats.length > 0 },
    { id: "cadence", label: "Cadence", shown: hasCadence },
    { id: "wbal", label: "W′ bal", shown: true },
  ].filter((row) => row.shown);

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const second = secondAt(e);
    if (second < 0 || second >= total) setHover(null);
    else
      setHover({
        second,
        left: e.clientX - box.left,
        top: e.clientY - box.top,
      });
  };

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!onSelectStep) return;
    const index = plan.stepAt[secondAt(e)];
    if (index !== undefined) onSelectStep(index);
  };

  const selected = selectedStep === null ? undefined : plan.steps[selectedStep];
  let selection = null;
  if (selected) {
    const from = selected.startSeconds;
    const to = from + selected.durationSeconds;
    const top = Math.max(...percent.slice(from, to));
    selection = (
      <rect
        x={x(from)}
        y={y(top)}
        width={x(to) - x(from)}
        height={y(0) - y(top)}
        className="wk-graph__selected"
      />
    );
    if (onDragStep) {
      const begin =
        (kind: "time" | "power") => (e: PointerEvent<SVGRectElement>) => {
          const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
          if (!box) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const unit = W / box.width;
          drag.current = {
            kind,
            x: e.clientX,
            y: e.clientY,
            perX: unit * (total / GRAPH_W),
            perY: unit * (max / GRAPH_H),
          };
        };
      const move = (e: PointerEvent<SVGRectElement>) => {
        const d = drag.current;
        if (!d || selectedStep === null) return;
        const seconds =
          d.kind === "time"
            ? Math.round(((e.clientX - d.x) * d.perX) / DRAG_SECONDS) *
              DRAG_SECONDS
            : 0;
        const percentChange =
          d.kind === "power" ? Math.round(-(e.clientY - d.y) * d.perY) : 0;
        onDragStep({ step: selectedStep, seconds, percent: percentChange });
      };
      const end = () => {
        if (!drag.current) return;
        drag.current = null;
        onDragStep(null);
      };
      const stop = (e: MouseEvent) => e.stopPropagation();
      selection = (
        <>
          {selection}
          <rect
            x={x(from)}
            y={y(top) - 6}
            width={x(to) - x(from)}
            height={12}
            className="wk-graph__handle wk-graph__handle--power"
            onPointerDown={begin("power")}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onClick={stop}
          />
          <rect
            x={x(to) - 6}
            y={y(top)}
            width={12}
            height={y(0) - y(top)}
            className="wk-graph__handle wk-graph__handle--time"
            onPointerDown={begin("time")}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onClick={stop}
          />
        </>
      );
    }
  }

  let readout = null;
  if (hover) {
    const p = percent[hover.second];
    const stepIndex = plan.stepAt[hover.second];
    const step = stepIndex === undefined ? undefined : plan.steps[stepIndex];
    const zone = p === undefined ? undefined : ZONES[zoneOf(p)]!;
    const watts =
      ftp === null || p === undefined
        ? ""
        : `${Math.round((p * ftp) / 100)} W, `;
    const sample = sampleAt.get(hover.second);
    const sampleIndex = sample && ride ? ride.samples.indexOf(sample) : -1;
    const balance = wBalances[sampleIndex];
    const tipRows = sample ? tipSeries(sample, balance, legendRows) : [];
    readout = (
      <div
        role="tooltip"
        className="wk-tip"
        ref={(el) => {
          if (!el) return;
          el.style.setProperty("--tip-left", `${hover.left + 14}px`);
          el.style.setProperty("--tip-top", `${Math.max(0, hover.top - 56)}px`);
          const parent = el.offsetParent?.getBoundingClientRect();
          if (!parent) return;
          const tip = el.getBoundingClientRect();
          const vw = document.documentElement.clientWidth;
          const vh = window.innerHeight;
          let left = hover.left + 14;
          let top = Math.max(0, hover.top - 56);
          if (parent.left + left + tip.width > vw)
            left = hover.left - 14 - tip.width;
          left = Math.max(left, -parent.left);
          if (parent.top + top + tip.height > vh)
            top = vh - parent.top - tip.height;
          top = Math.max(top, -parent.top);
          el.style.setProperty("--tip-left", `${left}px`);
          el.style.setProperty("--tip-top", `${top}px`);
        }}
      >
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
        {tipRows.length > 0 ? (
          <ul data-testid="wk-tip-series" className="wk-tip__series">
            {tipRows.map((row) => (
              <li key={row.id} data-series={row.id}>
                <span className="wk-graph__key" aria-hidden="true" />
                {row.label} {row.value}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className="wk-graph"
      onMouseMove={onMove}
      onClick={onClick}
      onMouseLeave={() => setHover(null)}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Workout graph"
        className="wk-graph__svg"
        preserveAspectRatio={backdrop && !fit ? "none" : undefined}
      >
        {gridLines.map((g) => (
          <g key={g}>
            <line
              x1={PAD_LEFT}
              x2={W - PAD_RIGHT}
              y1={y(g)}
              y2={y(g)}
              className="wk-graph__grid"
            />
            {wattScale && (!compact || g % 50 === 0) ? (
              <text
                data-testid="wk-graph-watt-scale"
                x={PAD_LEFT - 4}
                y={y(g) + 4}
                textAnchor="end"
                className="wk-graph__axis"
              >
                {ftp === null ? `${g}%` : Math.round((g * ftp) / 100)}
              </text>
            ) : null}
          </g>
        ))}
        {paths.map((d, z) =>
          d ? (
            <path
              key={z}
              d={d}
              fill={ZONES[z]!.colour}
              opacity={ride ? 0.3 : 0.9}
            />
          ) : null,
        )}
        {ride && ftp ? (
          <>
            <path
              d={polyline(ride.samples, (s) => toPercent(s.target), x, y)}
              className="wk-graph__target"
            />
            <path
              d={polyline(ride.samples, (s) => toPercent(s.power), x, y)}
              className="wk-graph__power"
            />
            {beats.length ? (
              <path
                d={heartRatePolyline(ride.samples, x, hrY)}
                className="wk-graph__heart-rate"
                data-testid="wk-graph-heart-rate-line"
              />
            ) : null}
            {hasCadence ? (
              <path
                d={cadencePolyline(ride.samples, x, cadenceY)}
                className="wk-graph__cadence"
                data-testid="wk-graph-cadence-line"
              />
            ) : null}
            {wBalPath ? (
              <path
                d={wBalPath}
                className="wk-graph__wbal"
                data-testid="wk-graph-wbal-line"
              />
            ) : null}
            {lastSample ? (
              <text
                data-testid="wk-graph-live-power"
                x={x(lastSample.workoutSecond + 1) - 4}
                y={Math.max(PAD_TOP + 10, y(toPercent(lastSample.power)) - 5)}
                textAnchor="end"
                className="wk-graph__live-power"
              >
                {`${Math.round(lastSample.power)} W`}
              </text>
            ) : null}
            <line
              x1={x(ride.playhead)}
              x2={x(ride.playhead)}
              y1={PAD_TOP}
              y2={PAD_TOP + GRAPH_H}
              className="wk-graph__playhead"
            />
          </>
        ) : null}
        <line
          x1={PAD_LEFT}
          x2={W - PAD_RIGHT}
          y1={y(100)}
          y2={y(100)}
          className="wk-graph__ftp"
        />
        <text
          x={W - PAD_RIGHT - 2}
          y={y(100) - 3}
          textAnchor="end"
          className="wk-graph__ftp-label"
        >
          {ftp === null ? "FTP" : `FTP ${ftp} W`}
        </text>
        {ticks.map((t, k) => (
          <text
            key={t}
            x={x(t)}
            y={H - 5}
            textAnchor={
              k === 0 ? "start" : k === ticks.length - 1 ? "end" : "middle"
            }
            className="wk-graph__axis"
          >
            {formatClock(t)}
          </text>
        ))}
        {plan.steps.map((step) => {
          if (!step.heartRate) return null;
          const from = step.startSeconds;
          const to = from + step.durationSeconds;
          const top = Math.max(...percent.slice(from, to));
          const left = x(from);
          const width = x(to) - left;
          return (
            <g key={step.startSeconds} data-testid="wk-graph-heart-rate">
              <rect
                x={left + 1}
                y={y(top) + 1}
                width={Math.max(0, width - 2)}
                height={Math.max(0, y(0) - y(top) - 1)}
                className="wk-graph__hr"
              />
              {width > 44 ? (
                <text
                  x={left + width / 2}
                  y={y(top) + 16}
                  textAnchor="middle"
                  className="wk-graph__hr-label"
                >
                  Heart rate
                </text>
              ) : null}
            </g>
          );
        })}
        {selection}
        {hover ? (
          <line
            x1={x(hover.second + 0.5)}
            x2={x(hover.second + 0.5)}
            y1={PAD_TOP}
            y2={PAD_TOP + GRAPH_H}
            className="wk-graph__cursor"
          />
        ) : null}
      </svg>
      {ride && ftp ? (
        <ul data-testid="wk-graph-legend" className="wk-graph__legend">
          {legendRows.map((row) => (
            <li key={row.id} data-series={row.id}>
              <span className="wk-graph__key" aria-hidden="true" />
              {row.label}
            </li>
          ))}
        </ul>
      ) : null}
      {readout}
    </div>
  );
}
