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
import { type DistanceView, nextDistanceView } from "./distanceSetting.js";
import { Icon } from "./icons.js";
import { resolveColour, zoneEdge } from "./zoneColour.js";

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

function WorkPill({
  workKj,
  energyUnit,
  onCycleEnergy,
}: {
  workKj: number | null;
  energyUnit: EnergyUnit;
  onCycleEnergy?: ((next: EnergyUnit) => void) | undefined;
}) {
  const work = formatEnergy(workKj ?? 0, energyUnit);
  const workValue = workKj === null ? PLACEHOLDER : work.value;
  if (onCycleEnergy === undefined)
    return <ReadoutTile label="Work" value={workValue} unit={work.unit} />;
  return (
    <button
      type="button"
      className="ride-pill ride-pill--button"
      aria-label={`Work in ${work.unit}. Activate to change the unit.`}
      onClick={() => onCycleEnergy(nextEnergyUnit(energyUnit))}
    >
      <span className="ride-pill-label">Work</span>
      <b>{workValue}</b>
      <span className="ride-pill-unit">{work.unit}</span>
    </button>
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
  return (
    <section className="ride-pills ride-summary" aria-label="Ride summary">
      <ReadoutTile label="Average power" value={p.averagePower} unit="W" />
      <WorkPill
        workKj={p.workKj}
        energyUnit={p.energyUnit ?? "kj"}
        onCycleEnergy={p.onCycleEnergy}
      />
      <ReadoutTile label="Load" value={p.load} unit={p.plannedLoad} />
    </section>
  );
}

export interface LapLineProps {
  readonly position: string;
  readonly name: string;
  readonly target: string | null;
  readonly finished?: boolean;
}

export function LapLine(p: LapLineProps) {
  return (
    <section className="ride-lapline" aria-label="Lap and Workout profile">
      <span className="ride-lapline__where">
        {p.finished ? "Ride finished" : `Current Lap · ${p.position}`}
      </span>
      <b className="ride-lapline__name">{p.name}</b>
      {p.target === null ? null : (
        <span className="ride-lapline__target">{p.target}</span>
      )}
    </section>
  );
}

export interface PillGridProps {
  readonly vitals?: {
    readonly heartRate: string;
    readonly cadence: string;
    readonly load: string;
    readonly plannedLoad: string;
  };
  readonly heartRate?: { label: string; value: string; unit: string } | null;
  readonly speed: string;
  readonly distance: string;
  readonly distanceView: DistanceView;
  readonly onCycleDistanceView: (next: DistanceView) => void;
  readonly averagePower: string;
  readonly workKj: number | null;
  readonly energyUnit: EnergyUnit;
  readonly onCycleEnergy: (next: EnergyUnit) => void;
  readonly load: string;
  readonly plannedLoad: string;
  readonly elapsed: string;
  readonly toGo: string;
}

export function PillGrid(p: PillGridProps) {
  const showSpeed = p.distanceView === "speed";
  const label = showSpeed ? "Speed" : "Distance";
  const value = showSpeed ? p.speed : p.distance;
  const unit = showSpeed ? "km/h" : "km";
  return (
    <>
      {p.vitals ? (
        <section
          className="ride-vitals"
          aria-label="Heart rate, Cadence and Load"
        >
          <div className="ride-pill" data-vital="heart-rate">
            <span className="ride-pill-label">Heart rate</span>
            <b>{p.vitals.heartRate}</b>
            <span className="ride-pill-unit">bpm</span>
          </div>
          <div className="ride-pill" data-vital="cadence">
            <span className="ride-pill-label">Cadence</span>
            <b>{p.vitals.cadence}</b>
            <span className="ride-pill-unit">rpm</span>
          </div>
          <div className="ride-pill" data-vital="load">
            <span className="ride-pill-label">Load</span>
            <b>{p.vitals.load}</b>
            <span className="ride-pill-unit">
              {p.vitals.plannedLoad === "" ? "" : `of ${p.vitals.plannedLoad}`}
            </span>
          </div>
        </section>
      ) : null}
      <section
        className="ride-pills ride-tiles ride-grid9"
        aria-label="Ride numbers"
      >
        {p.heartRate ? <ReadoutTile {...p.heartRate} /> : null}
        <button
          type="button"
          className="ride-pill ride-pill--button"
          aria-label={`${label} in ${unit}. Activate to change the view.`}
          onClick={() =>
            p.onCycleDistanceView(nextDistanceView(p.distanceView))
          }
        >
          <span className="ride-pill-label">{label}</span>
          <b>{value}</b>
          <span className="ride-pill-unit">
            {value === PLACEHOLDER ? "" : unit}
          </span>
        </button>
        <ReadoutTile label="Average power" value={p.averagePower} unit="W" />
        <WorkPill
          workKj={p.workKj}
          energyUnit={p.energyUnit}
          onCycleEnergy={p.onCycleEnergy}
        />
        {p.vitals || p.plannedLoad !== "" ? null : (
          <ReadoutTile label="Load" value={p.load} unit="" />
        )}
        <ReadoutTile label="Elapsed" value={p.elapsed} unit="" />
        <ReadoutTile label="To go" value={p.toGo} unit="" />
      </section>
    </>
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
  readonly rings?: DialRings | null;
  readonly lapLeft?: string | null;
}

interface DialRings {
  readonly heartRate: {
    readonly bpm: number | null;
    readonly scale: DialScale;
  };
  readonly cadence: number | null;
  readonly load: { readonly done: number; readonly planned: number } | null;
}

const CADENCE_SCALE: DialScale = { min: 0, max: 120 };
const INNER_RING_WIDTH = 8;
const HEART_RATE_COLOUR = "#ff5d73";
const CADENCE_COLOUR = "#4fd1c5";
const LOAD_COLOUR = "#a78bfa";

function InnerRing({
  name,
  radius,
  fraction,
  colour,
}: {
  name: string;
  radius: number;
  fraction: number;
  colour: string;
}) {
  const length = 2 * Math.PI * radius;
  return (
    <g
      transform="rotate(135 110 110)"
      fill="none"
      strokeWidth={INNER_RING_WIDTH}
      strokeLinecap="round"
    >
      <circle
        cx="110"
        cy="110"
        r={radius}
        stroke="var(--color-track)"
        strokeDasharray={`${RING_SWEEP * length} ${length}`}
      />
      <circle
        data-ring={name}
        cx="110"
        cy="110"
        r={radius}
        stroke={colour}
        strokeOpacity={fraction > 0 ? 1 : 0}
        className="ride-ring-glow"
        strokeDasharray={`${fraction * RING_SWEEP * length} ${length}`}
      />
    </g>
  );
}

function loadFraction(load: { done: number; planned: number }): number {
  return load.planned > 0
    ? Math.min(1, Math.max(0, load.done / load.planned))
    : 0;
}

function roundedOrPlaceholder(value: number | null): string {
  return value === null ? PLACEHOLDER : String(Math.round(value));
}

function RingLabel({
  name,
  value,
  unit,
}: {
  name: string;
  value: string;
  unit: string;
}) {
  return (
    <span className="ride-ring-label" data-ring-label={name}>
      <b>{value}</b> {unit}
    </span>
  );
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
  rings = null,
  lapLeft = null,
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
            data-ring="power-edge"
            cx="110"
            cy="110"
            r={RING_RADIUS}
            strokeOpacity={filled > 0 ? 1 : 0}
            stroke={zoneEdge(zone?.colour ?? "")}
            strokeWidth="18"
            strokeDasharray={arc(filled)}
          />
          <circle
            data-ring="power"
            cx="110"
            cy="110"
            r={RING_RADIUS}
            strokeOpacity={filled > 0 ? 1 : 0}
            stroke={zone?.colour ?? "var(--color-track)"}
            strokeDasharray={arc(filled)}
          />
        </g>
        {rings ? (
          <>
            <InnerRing
              name="heart-rate"
              radius={78}
              fraction={arcFraction(rings.heartRate.bpm, rings.heartRate.scale)}
              colour={HEART_RATE_COLOUR}
            />
            <InnerRing
              name="cadence"
              radius={66}
              fraction={arcFraction(rings.cadence, CADENCE_SCALE)}
              colour={CADENCE_COLOUR}
            />
            {rings.load ? (
              <InnerRing
                name="load"
                radius={54}
                fraction={loadFraction(rings.load)}
                colour={LOAD_COLOUR}
              />
            ) : null}
          </>
        ) : null}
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
      {lapLeft === null ? null : (
        <div className="ride-dial-lapblock">
          <output
            className="ride-dial-lap"
            aria-label="Lap left"
            aria-live="off"
          >
            {lapLeft}
          </output>
          <span className="ride-dial-lap-word" aria-hidden="true">
            remaining
          </span>
        </div>
      )}
      {rings ? (
        <div className="ride-ring-readings">
          <RingLabel
            name="heart-rate"
            value={roundedOrPlaceholder(rings.heartRate.bpm)}
            unit="bpm"
          />
          <RingLabel
            name="cadence"
            value={roundedOrPlaceholder(rings.cadence)}
            unit="rpm"
          />
          {rings.load ? (
            <RingLabel
              name="load"
              value={`${rings.load.done.toFixed(1)} / ${rings.load.planned.toFixed(1)}`}
              unit="Load"
            />
          ) : null}
        </div>
      ) : null}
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
    ref.current?.style.setProperty("--zone-edge", zoneEdge(colour));
    const hex = resolveColour(colour);
    ref.current?.style.setProperty(
      "--zone-fg",
      hex ? onZoneColour(hex) : "var(--color-text)",
    );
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
