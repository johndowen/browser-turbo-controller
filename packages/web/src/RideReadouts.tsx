import { type EnergyUnit, formatEnergy, nextEnergyUnit } from "@turbo/core";
import type { ReactNode } from "react";
import { useLayoutEffect, useRef } from "react";
import { Button } from "./components.js";
import {
  arcFraction,
  type DialScale,
  onZoneColour,
  POWER_SCALE,
  RING_SWEEP_DEGREES,
  targetAngle,
} from "./dial.js";
import { Icon } from "./icons.js";

export const PLACEHOLDER = "–";

export function ReadoutTile({
  label,
  value,
  unit,
}: {
  label: string;
  value: string;
  unit: string;
}) {
  return (
    <div className="ride-pill">
      <span className="ride-pill-label">{label}</span>
      <b>{value}</b>
      <span className="ride-pill-unit">
        {value === PLACEHOLDER ? "" : unit}
      </span>
    </div>
  );
}

export interface SummaryStripProps {
  readonly averagePower: string;
  readonly workKj: number | null;
  readonly energyUnit?: EnergyUnit;
  readonly onCycleEnergy?: (next: EnergyUnit) => void;
  readonly load: string;
  readonly plannedLoad: string;
}

export function SummaryStrip(p: SummaryStripProps) {
  const work = formatEnergy(p.workKj ?? 0, p.energyUnit ?? "kj");
  const workValue = p.workKj === null ? PLACEHOLDER : work.value;
  return (
    <section className="ride-pills ride-summary" aria-label="Ride summary">
      <ReadoutTile label="Average power" value={p.averagePower} unit="W" />
      {p.onCycleEnergy === undefined ? (
        <ReadoutTile label="Work" value={workValue} unit={work.unit} />
      ) : (
        <button
          type="button"
          className="ride-pill ride-pill--button"
          aria-label={`Work in ${work.unit}. Activate to change the unit.`}
          onClick={() =>
            p.onCycleEnergy?.(nextEnergyUnit(p.energyUnit ?? "kj"))
          }
        >
          <span className="ride-pill-label">Work</span>
          <b>{workValue}</b>
          <span className="ride-pill-unit">{work.unit}</span>
        </button>
      )}
      <ReadoutTile label="Load" value={p.load} unit={p.plannedLoad} />
    </section>
  );
}

export interface CurrentLapCardProps {
  readonly position: string;
  readonly name: string;
  readonly target: string | null;
  readonly timeLeft: string | null;
  readonly finished?: boolean;
  readonly elapsed: string;
  readonly toGo: string;
  readonly children?: ReactNode;
}

export function CurrentLapCard(p: CurrentLapCardProps) {
  return (
    <section
      className="ride-card ride-profile"
      aria-label="Lap and Workout profile"
    >
      <p className="ride-lap-label">
        {p.finished ? "Ride finished" : `Current Lap · ${p.position}`}
      </p>
      <div className="ride-lap-head">
        <div className="ride-lap-text">
          <h3 className="ride-lap-name">{p.name}</h3>
          {p.target === null ? null : (
            <p className="ride-lap-target">{p.target}</p>
          )}
        </div>
        {p.timeLeft === null ? null : (
          <p className="ride-lap-left">
            <b>{p.timeLeft}</b>
            <span className="ride-pill-label">Lap left</span>
          </p>
        )}
      </div>
      {p.children}
      <div className="ride-times">
        <ReadoutTile label="Elapsed" value={p.elapsed} unit="" />
        <ReadoutTile label="To go" value={p.toGo} unit="" />
      </div>
    </section>
  );
}

const RING_RADIUS = 90;
const RING_SWEEP = RING_SWEEP_DEGREES / 360;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const targetMarkerLine = {
  x1: 110 + RING_RADIUS - 15,
  x2: 110 + RING_RADIUS + 15,
  y1: 110,
  y2: 110,
};

export interface PowerDialProps {
  readonly power: number | null;
  readonly target: number | null;
  readonly finished: boolean;
  readonly zone: { id: string; name: string; colour: string } | null;
  readonly heartRate?: {
    readonly bpm: number | null;
    readonly target: number;
    readonly scale: DialScale;
  } | null;
}

function dialTargetText(
  target: number | null,
  heartRate: PowerDialProps["heartRate"],
): string | null {
  if (heartRate) return `Target ${heartRate.target} bpm`;
  if (target === null) return null;
  return `Target ${target} W`;
}

export function PowerDial({
  power,
  target,
  finished,
  zone,
  heartRate = null,
}: PowerDialProps) {
  const scale = heartRate ? heartRate.scale : POWER_SCALE;
  const shown = heartRate ? heartRate.bpm : power;
  const filled = arcFraction(shown, scale) * RING_SWEEP * RING_LENGTH;
  const angle = targetAngle(heartRate ? heartRate.target : target, scale);
  const arc = (length: number) => `${length} ${RING_LENGTH}`;
  const dialValue = shown === null ? PLACEHOLDER : Math.round(shown);
  const targetText = dialTargetText(target, heartRate);
  return (
    <div className={finished ? "ride-dial ride-dial-finished" : "ride-dial"}>
      <svg viewBox="0 0 220 220" aria-hidden="true">
        <g
          transform="rotate(135 110 110)"
          fill="none"
          strokeWidth="16"
          strokeLinecap="round"
        >
          <circle
            cx="110"
            cy="110"
            r={RING_RADIUS}
            stroke="var(--color-track)"
            strokeDasharray={arc(RING_SWEEP * RING_LENGTH)}
          />
          <circle
            cx="110"
            cy="110"
            r={RING_RADIUS}
            strokeOpacity={filled > 0 ? 1 : 0}
            stroke={zone?.colour ?? "var(--color-track)"}
            strokeDasharray={arc(filled)}
          />
        </g>
        {angle === null ? null : (
          <g transform={`rotate(${angle} 110 110)`} data-testid="dial-target">
            <line
              {...targetMarkerLine}
              stroke="var(--color-bg)"
              strokeWidth="9"
            />
            <line
              {...targetMarkerLine}
              stroke="var(--color-text)"
              strokeWidth="4"
            />
          </g>
        )}
      </svg>
      <span className="ride-dial-scale ride-dial-scale--min">{scale.min}</span>
      <span className="ride-dial-scale ride-dial-scale--max">{scale.max}</span>
      <div className="ride-dial-text">
        <output
          className="ride-dial-power"
          aria-label={heartRate ? "Heart rate" : "Power"}
          aria-live="off"
        >
          {dialValue}
        </output>
        <span className="ride-dial-unit">{heartRate ? "BPM" : "WATTS"}</span>
        {targetText === null ? null : (
          <span className="ride-dial-target">{targetText}</span>
        )}
        {zone === null ? null : <ZonePill {...zone} />}
      </div>
    </div>
  );
}

function ZonePill({
  id,
  name,
  colour,
}: {
  id: string;
  name: string;
  colour: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    ref.current?.style.setProperty("--zone-bg", colour);
    ref.current?.style.setProperty("--zone-fg", onZoneColour(colour));
  }, [colour]);
  return (
    <em ref={ref} className="ride-zone">
      {id} {name}
    </em>
  );
}

export interface RideSavedProps {
  readonly duration: string;
  readonly distance: string;
  readonly load: string;
  readonly onOpenCalendar?: (() => void) | undefined;
  readonly onBack: () => void;
}

export function RideSaved(p: RideSavedProps) {
  return (
    <section className="ride-saved" aria-label="Ride saved">
      <h3 className="ride-saved__title">
        <Icon name="check" />
        Ride saved
      </h3>
      <p className="ride-saved__text">
        This Ride is saved and appears on your Calendar.
      </p>
      <dl className="ride-saved__facts">
        <div>
          <dt>Duration</dt>
          <dd>{p.duration}</dd>
        </div>
        <div>
          <dt>Distance</dt>
          <dd>{p.distance} km</dd>
        </div>
        <div>
          <dt>Load</dt>
          <dd>{p.load}</dd>
        </div>
      </dl>
      <div className="ride-saved__actions">
        {p.onOpenCalendar ? (
          <Button variant="primary" onClick={p.onOpenCalendar}>
            View on Calendar
          </Button>
        ) : null}
        <Button
          variant={p.onOpenCalendar ? "secondary" : "primary"}
          onClick={p.onBack}
        >
          Back to library
        </Button>
      </div>
    </section>
  );
}
