// PROTOTYPE, throwaway: four structurally different Ride and pre-ride screens.
// Mounted by RideScreen / PreRide when ?variant= is not "current". All controls call the host's real handlers.
import {
  type LapTableRow,
  lapTable,
  liveStats,
  type RideState,
  targetPower,
  ZONES,
  type Zone,
  zoneOf,
} from "@turbo/core";
import type { ReactNode } from "react";
import { Button } from "./components.js";
import { onZoneColour } from "./dial.js";
import { formatClock, formatDuration } from "./format.js";
import { Icon } from "./icons.js";
import type { Key } from "./PrototypeVariantSwitcher.js";
import { stepName } from "./WorkoutGraph.js";
import "./prototypeRideVariants.css";

type Variant = Exclude<Key, "current">;
type Message = { text: string; bad: boolean } | null;
const DASH = "–";

// ---------------------------------------------------------------- Ride

export interface ProtoRideProps {
  variant: Variant;
  state: RideState;
  over: boolean;
  discarded: boolean;
  statusText: string;
  notice: string | null;
  message: Message;
  canLower: boolean;
  canRaise: boolean;
  showOpenDevices: boolean;
  onBack: () => void;
  onPause: () => void;
  onResume: () => void;
  onAdjust: (by: 1 | -1) => void;
  onSkipStep: () => void;
  onLap: () => void;
  onFinish: () => void;
  onDiscard: () => void;
  onOpenDevices: () => void;
  onPairTurbo: (() => void) | null;
  onPairStrap: (() => void) | null;
  graph: ReactNode;
  laps: ReactNode;
  simulator: ReactNode;
}

function derive(state: RideState) {
  const live = liveStats(state);
  const last = state.samples[state.samples.length - 1];
  const total = state.plan.durationSeconds;
  const inWorkout = state.workoutSeconds < total && state.phase !== "finished";
  const stepIndex =
    state.plan.stepAt[Math.min(state.workoutSeconds, total - 1)] ?? 0;
  const step = inWorkout ? (state.plan.steps[stepIndex] ?? null) : null;
  const stepLeft = step
    ? step.startSeconds + step.durationSeconds - state.workoutSeconds
    : null;
  const power = last?.power ?? null;
  const zone: Zone | null =
    power === null ? null : (ZONES[zoneOf((power / state.ftp) * 100)] ?? null);
  const target =
    inWorkout && state.plan.watts
      ? targetPower({ ...state, phase: "riding" })
      : null;
  const n = (v: number | null | undefined, digits = 0) =>
    v === null || v === undefined ? DASH : v.toFixed(digits);
  const hasDistance = state.distance > 0 || last?.distance != null;
  return {
    live,
    inWorkout,
    step,
    stepIndex,
    stepCount: state.plan.steps.length,
    stepLeft,
    power,
    zone,
    target,
    delta:
      power !== null && target !== null ? Math.round(power - target) : null,
    lapName: step ? stepName(step) : "Cool-down",
    lapLeft: stepLeft === null ? DASH : formatClock(stepLeft),
    stepFraction:
      step && stepLeft !== null ? 1 - stepLeft / step.durationSeconds : 0,
    t: {
      power: n(power),
      target: n(target),
      hr: n(last?.heartRate),
      cadence: n(last?.cadence),
      speed: n(last?.speed == null ? null : last.speed * 3.6, 1),
      distance: hasDistance ? (state.distance / 1000).toFixed(2) : DASH,
      avg: n(live.averagePower),
      work: live.averagePower === null ? DASH : n(live.workKj),
      load: live.load === null ? DASH : live.load.toFixed(0),
      elapsed: formatClock(live.elapsedSeconds),
      toGo: formatClock(live.remainingSeconds),
    },
  };
}
type Derived = ReturnType<typeof derive>;

const withUnit = (value: string, unit: string) =>
  value === DASH ? DASH : `${value} ${unit}`;

/** Sets zone colours as CSS variables without inline style attributes. */
const zoneVars = (zone: Zone | null) => (el: HTMLElement | null) => {
  if (!el) return;
  if (zone) {
    el.style.setProperty("--pvr-zone", zone.colour);
    el.style.setProperty("--pvr-on-zone", onZoneColour(zone.colour));
  } else {
    el.style.removeProperty("--pvr-zone");
    el.style.removeProperty("--pvr-on-zone");
  }
};
const cssVar = (name: string, value: string) => (el: HTMLElement | null) => {
  el?.style.setProperty(name, value);
};

function Controls({ p, className }: { p: ProtoRideProps; className: string }) {
  return (
    <div
      className={`pvr-controls ${className}`}
      role="group"
      aria-label="Ride controls"
    >
      <Button disabled={p.over} onClick={p.onPause}>
        <Icon name="pause" />
        Pause
      </Button>
      <Button disabled={p.over} onClick={p.onResume}>
        <Icon name="play" />
        Resume
      </Button>
      <span className="pvr-intensity" role="group" aria-label="Intensity">
        <Button
          disabled={!p.canLower}
          aria-label="Lower intensity 1%"
          onClick={() => p.onAdjust(-1)}
        >
          <Icon name="minus" />
        </Button>
        <output aria-label="Intensity as percent of plan">
          {100 + p.state.adjustment}%
        </output>
        <Button
          disabled={!p.canRaise}
          aria-label="Raise intensity 1%"
          onClick={() => p.onAdjust(1)}
        >
          <Icon name="plus" />
        </Button>
      </span>
      <Button disabled={p.over} onClick={p.onSkipStep}>
        <Icon name="skip" />
        Skip Step
      </Button>
      <Button disabled={p.over} onClick={p.onLap}>
        <Icon name="lap" />
        Lap
      </Button>
      <Button disabled={p.over} onClick={p.onFinish}>
        <Icon name="finish" />
        Finish
      </Button>
      <Button variant="danger" disabled={p.discarded} onClick={p.onDiscard}>
        <Icon name="trash" />
        Discard…
      </Button>
      {p.onPairTurbo ? (
        <Button onClick={p.onPairTurbo}>Pair Turbo</Button>
      ) : null}
      {p.onPairStrap ? (
        <Button onClick={p.onPairStrap}>Pair heart-rate strap</Button>
      ) : null}
    </div>
  );
}

function Back({ p }: { p: ProtoRideProps }) {
  return (
    <Button compact onClick={p.onBack}>
      <Icon name="back" />
      Back to Library
    </Button>
  );
}

function Notes({ p }: { p: ProtoRideProps }) {
  const { state } = p;
  return (
    <div className="pvr-notes">
      {p.notice ? (
        <p role="status" className="pvr-warn">
          {p.notice}
        </p>
      ) : null}
      <p role="status">
        <b>{p.statusText}</b>
        {state.pauses.length > 0 ? (
          <span> · Gaps: {state.pauses.length}</span>
        ) : null}
        {state.turbo === "dropped" ? (
          <b className="pvr-bad"> · Turbo dropped</b>
        ) : null}
        {state.heartRate === "dropped" ? (
          <b className="pvr-bad"> · Heart-rate strap dropped</b>
        ) : null}
        {p.showOpenDevices ? (
          <>
            {" "}
            <Button compact onClick={p.onOpenDevices}>
              Open Devices
            </Button>
          </>
        ) : null}
      </p>
      {p.message ? (
        <p
          role={p.message.bad ? "alert" : "status"}
          className={p.message.bad ? "pvr-bad" : "pvr-muted"}
        >
          {p.message.text}
        </p>
      ) : null}
    </div>
  );
}

function Stat({ k, v, unit }: { k: string; v: string; unit?: string }) {
  return (
    <div className="pvr-stat">
      <dt>{k}</dt>
      <dd>
        {v}
        {unit && v !== DASH ? <small> {unit}</small> : null}
      </dd>
    </div>
  );
}

// night: one giant zone-tinted power number, time to go second, the rest in a thin strip.
function RideCockpit(p: ProtoRideProps) {
  const d = derive(p.state);
  // Where the power sits against target: 50% of target = left edge, 150% = right edge.
  const pos =
    d.power !== null && d.target
      ? Math.max(0, Math.min(100, (d.power / d.target - 0.5) * 100))
      : null;
  return (
    <section className="pvr pvr-cockpit" ref={zoneVars(d.zone)}>
      <header className="pvr-cockpit__top">
        <Back p={p} />
        <b>{p.state.name}</b>
        <span className="pvr-muted">{d.lapName}</span>
      </header>
      <div className="pvr-cockpit__focus">
        <b className="pvr-giant" aria-label="Power">
          {d.t.power}
        </b>
        <div className="pvr-cockpit__side">
          <span className="pvr-eyebrow">Target</span>
          <span className="pvr-big">
            {d.t.target}
            {d.target === null ? null : <small> W</small>}
          </span>
          <span className="pvr-delta">
            {d.delta === null ? DASH : `${d.delta > 0 ? "+" : ""}${d.delta} W`}
          </span>
          <span className="pvr-zonechip">
            {d.zone ? `${d.zone.id} ${d.zone.name}` : DASH}
          </span>
        </div>
      </div>
      <div className="pvr-ontarget" aria-hidden="true">
        {pos === null ? null : <i ref={cssVar("--pvr-pos", `${pos}%`)} />}
      </div>
      <div className="pvr-cockpit__second">
        <div>
          <span className="pvr-eyebrow">Lap to go</span>
          <span className="pvr-huge">{d.lapLeft}</span>
        </div>
        <div>
          <span className="pvr-eyebrow">Workout to go</span>
          <span className="pvr-huge pvr-dim">{d.t.toGo}</span>
        </div>
      </div>
      <dl className="pvr-strip">
        <Stat k="HR" v={d.t.hr} unit="bpm" />
        <Stat k="Cadence" v={d.t.cadence} unit="rpm" />
        <Stat k="Speed" v={d.t.speed} unit="km/h" />
        <Stat k="Dist" v={d.t.distance} unit="km" />
        <Stat k="Avg" v={d.t.avg} unit="W" />
        <Stat k="Work" v={d.t.work} unit="kJ" />
        <Stat k="Load" v={d.t.load} />
        <Stat k="Elapsed" v={d.t.elapsed} />
      </dl>
      <Notes p={p} />
      <Controls p={p} className="pvr-controls--bar" />
      <details className="pvr-more">
        <summary>Profile and Laps</summary>
        {p.graph}
        {p.laps}
      </details>
      {p.simulator}
    </section>
  );
}

function cueTarget(row: LapTableRow) {
  return row.targetFromWatts === row.targetToWatts
    ? `${row.targetFromWatts} W`
    : `${row.targetFromWatts}–${row.targetToWatts} W`;
}
function cueLabel(row: LapTableRow) {
  return `${row.label || "Step"}${
    row.repetition ? ` ${row.repetition.index}/${row.repetition.count}` : ""
  }`;
}

// paper: the cue sheet is the screen; live metrics are one table row on top.
function RideLog(p: ProtoRideProps) {
  const d = derive(p.state);
  const rows = lapTable(p.state);
  return (
    <section className="pvr pvr-log">
      <header className="pvr-log__top">
        <Back p={p} />
        <h1>Ride: {p.state.name}</h1>
      </header>
      <div className="pvr-scroll">
        <table className="pvr-table pvr-live">
          <thead>
            <tr>
              <th>Power</th>
              <th>Target</th>
              <th>Zone</th>
              <th>Heart rate</th>
              <th>Cadence</th>
              <th>Speed</th>
              <th>Distance</th>
              <th>Avg power</th>
              <th>Work</th>
              <th>Elapsed</th>
              <th>To go</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="pvr-live__power">{withUnit(d.t.power, "W")}</td>
              <td>{withUnit(d.t.target, "W")}</td>
              <td>{d.zone ? d.zone.id : DASH}</td>
              <td>{withUnit(d.t.hr, "bpm")}</td>
              <td>{withUnit(d.t.cadence, "rpm")}</td>
              <td>{withUnit(d.t.speed, "km/h")}</td>
              <td>{withUnit(d.t.distance, "km")}</td>
              <td>{withUnit(d.t.avg, "W")}</td>
              <td>{withUnit(d.t.work, "kJ")}</td>
              <td>{d.t.elapsed}</td>
              <td>{d.t.toGo}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <Notes p={p} />
      <Controls p={p} className="pvr-controls--text" />
      <h2>Cue sheet</h2>
      <ol className="pvr-cues">
        {rows.map((row) =>
          row.status === "current" ? (
            <li
              key={row.stepIndex}
              className="pvr-cue pvr-cue--now"
              aria-current="step"
            >
              <span className="pvr-eyebrow">
                Now · step {row.stepIndex + 1}
              </span>
              <h3>{cueLabel(row)}</h3>
              <dl className="pvr-cue__live">
                <Stat k="Left" v={d.lapLeft} />
                <Stat
                  k="Target"
                  v={d.target === null ? cueTarget(row) : `${d.target} W`}
                />
                <Stat k="Power" v={d.t.power} unit="W" />
                <Stat
                  k="Lap avg"
                  v={
                    row.averagePower === null
                      ? DASH
                      : String(Math.round(row.averagePower))
                  }
                  unit="W"
                />
                <Stat
                  k="Lap HR"
                  v={
                    row.averageHeartRate === null
                      ? DASH
                      : String(Math.round(row.averageHeartRate))
                  }
                  unit="bpm"
                />
              </dl>
              <progress
                max={1}
                value={d.stepFraction}
                aria-label="Step progress"
              />
            </li>
          ) : row.status === "completed" ? (
            <li key={row.stepIndex} className="pvr-cue pvr-cue--done">
              <s>
                {cueLabel(row)}, {formatDuration(row.durationSeconds)} at{" "}
                {cueTarget(row)}
              </s>
              <span>
                {row.skipped
                  ? "skipped"
                  : `${
                      row.averagePower === null
                        ? DASH
                        : `${Math.round(row.averagePower)} W`
                    } avg, ${
                      row.averageHeartRate === null
                        ? DASH
                        : `${Math.round(row.averageHeartRate)} bpm`
                    }`}
              </span>
            </li>
          ) : (
            <li key={row.stepIndex} className="pvr-cue">
              <span>
                {cueLabel(row)}, {formatDuration(row.durationSeconds)} at{" "}
                {cueTarget(row)}
              </span>
              <span className="pvr-muted">
                at {formatClock(row.startSeconds)}
              </span>
            </li>
          ),
        )}
        {d.inWorkout ? null : (
          <li className="pvr-cue pvr-cue--now">
            <h3>{p.state.phase === "finished" ? "Finished" : "Cool-down"}</h3>
          </li>
        )}
      </ol>
      <h2>Profile</h2>
      {p.graph}
      {p.simulator}
    </section>
  );
}

function Tile({
  k,
  v,
  unit,
  sub,
  className = "",
  zone,
}: {
  k: string;
  v: string;
  unit?: string;
  sub?: string | undefined;
  className?: string;
  zone?: Zone | null;
}) {
  return (
    <div
      className={`pvr-tile ${className}`}
      ref={zone === undefined ? undefined : zoneVars(zone)}
    >
      <span className="pvr-tile__k">{k}</span>
      <b>
        {v}
        {unit && v !== DASH ? <small> {unit}</small> : null}
      </b>
      {sub ? <span className="pvr-tile__sub">{sub}</span> : null}
    </div>
  );
}

// velodrome: profile band on top, segmented controls, a grid of equal big tiles.
function RideBoard(p: ProtoRideProps) {
  const d = derive(p.state);
  return (
    <section className="pvr pvr-board">
      <header className="pvr-board__top">
        <Back p={p} />
        <b>{p.state.name}</b>
      </header>
      <div className="pvr-band">{p.graph}</div>
      <Controls p={p} className="pvr-controls--seg" />
      <Notes p={p} />
      <div className="pvr-tiles">
        <Tile
          k="Power"
          v={d.t.power}
          unit="W"
          sub={d.zone ? `${d.zone.id} ${d.zone.name}` : undefined}
          className="pvr-tile--zone"
          zone={d.zone}
        />
        <Tile
          k="Target"
          v={d.t.target}
          unit="W"
          sub={
            d.delta === null
              ? undefined
              : `${d.delta > 0 ? "+" : ""}${d.delta} W off`
          }
        />
        <Tile k="Heart rate" v={d.t.hr} unit="bpm" />
        <Tile k="Cadence" v={d.t.cadence} unit="rpm" />
        <Tile k="Lap to go" v={d.lapLeft} sub={`Workout ${d.t.toGo} to go`} />
        <Tile
          k="Lap"
          v={d.inWorkout ? `${d.stepIndex + 1}/${d.stepCount}` : DASH}
          sub={d.lapName}
        />
      </div>
      <div className="pvr-tiles pvr-tiles--small">
        <Tile k="Speed" v={d.t.speed} unit="km/h" />
        <Tile k="Distance" v={d.t.distance} unit="km" />
        <Tile k="Avg power" v={d.t.avg} unit="W" />
        <Tile k="Work" v={d.t.work} unit="kJ" />
        <Tile k="Load" v={d.t.load} />
        <Tile k="Elapsed" v={d.t.elapsed} />
      </div>
      {p.laps}
      {p.simulator}
    </section>
  );
}

// studio: toolbar on top, narrow column of live numbers, big chart + laps on the right.
function RideSplit(p: ProtoRideProps) {
  const d = derive(p.state);
  return (
    <section className="pvr pvr-split">
      <header className="pvr-split__toolbar">
        <Back p={p} />
        <b>{p.state.name}</b>
        <Controls p={p} className="pvr-controls--toolbar" />
      </header>
      <div className="pvr-split__body">
        <aside className="pvr-split__nums" aria-label="Ride readouts">
          <dl ref={zoneVars(d.zone)}>
            <div className="pvr-stat pvr-stat--lead">
              <dt>Power</dt>
              <dd>
                {d.t.power}
                {d.power === null ? null : <small> W</small>}
              </dd>
              <span className="pvr-zonechip">
                {d.zone ? `${d.zone.id} ${d.zone.name}` : DASH}
              </span>
            </div>
            <Stat k="Target" v={d.t.target} unit="W" />
            <Stat k="Heart rate" v={d.t.hr} unit="bpm" />
            <Stat k="Cadence" v={d.t.cadence} unit="rpm" />
            <Stat k="Speed" v={d.t.speed} unit="km/h" />
            <Stat k="Distance" v={d.t.distance} unit="km" />
            <Stat k="Average power" v={d.t.avg} unit="W" />
            <Stat k="Work" v={d.t.work} unit="kJ" />
            <Stat k="Load" v={d.t.load} />
            <Stat k="Elapsed" v={d.t.elapsed} />
            <Stat k="To go" v={d.t.toGo} />
          </dl>
        </aside>
        <article className="pvr-split__main">
          <span className="pvr-eyebrow">Current Lap</span>
          <h1>
            {d.lapName}
            {d.stepLeft === null ? "" : `, ${d.lapLeft} left`}
          </h1>
          <Notes p={p} />
          {p.graph}
          {p.laps}
          {p.simulator}
        </article>
      </div>
    </section>
  );
}

export function PrototypeRide(p: ProtoRideProps) {
  if (p.variant === "night") return <RideCockpit {...p} />;
  if (p.variant === "paper") return <RideLog {...p} />;
  if (p.variant === "velodrome") return <RideBoard {...p} />;
  return <RideSplit {...p} />;
}

// ---------------------------------------------------------------- Pre-ride

export interface ProtoPreRideDevice {
  label: string;
  status: string;
  name: string | null;
  hint: string | null;
}

export interface ProtoPreRideProps {
  variant: Variant;
  name: string;
  duration: string | null;
  load: number | null;
  zones: { zone: Zone; seconds: number }[];
  ftp: number | null;
  devices: ProtoPreRideDevice[];
  adapterUnavailable: boolean;
  showOpenDevices: boolean;
  showUseSimulated: boolean;
  useSimulated: boolean;
  blocker: string | null;
  message: Message;
  onBack: () => void;
  onOpenDevices: () => void;
  onUseSimulated: () => void;
  onStart: () => void;
  graph: ReactNode;
  simulator: ReactNode;
}

const READY_NOTE = "The Ride starts Paused until you start pedalling.";
const ok = (d: ProtoPreRideDevice) =>
  d.status === "Connected" || d.status === "Simulated";

function PreBack({ p }: { p: ProtoPreRideProps }) {
  return (
    <Button compact onClick={p.onBack}>
      <Icon name="back" />
      Back
    </Button>
  );
}

function Start({
  p,
  className = "",
}: {
  p: ProtoPreRideProps;
  className?: string;
}) {
  return (
    <Button
      variant="primary"
      className={className}
      disabled={p.blocker !== null}
      aria-describedby="pvr-preride-note"
      onClick={p.onStart}
    >
      <Icon name="play" />
      Start Ride
    </Button>
  );
}

function PreNote({ p }: { p: ProtoPreRideProps }) {
  return (
    <>
      <p id="pvr-preride-note" className="pvr-muted">
        {p.blocker ?? READY_NOTE}
      </p>
      {p.adapterUnavailable ? (
        <p role="alert" className="pvr-bad">
          Bluetooth isn't responding.
        </p>
      ) : null}
      {p.message ? (
        <p
          role={p.message.bad ? "alert" : "status"}
          className={p.message.bad ? "pvr-bad" : "pvr-muted"}
        >
          {p.message.text}
        </p>
      ) : null}
    </>
  );
}

function DeviceActions({ p }: { p: ProtoPreRideProps }) {
  return (
    <div className="pvr-row">
      {p.showOpenDevices ? (
        <Button onClick={p.onOpenDevices}>Open Devices</Button>
      ) : null}
      {p.showUseSimulated ? (
        <Button aria-pressed={p.useSimulated} onClick={p.onUseSimulated}>
          Use simulated Turbo
        </Button>
      ) : null}
    </div>
  );
}

const deviceText = (d: ProtoPreRideDevice) =>
  `${d.status}${d.name ? `: ${d.name}` : ""}`;

// night: hero with one giant Start action; devices in a thin strip.
function PreCockpit(p: ProtoPreRideProps) {
  return (
    <section className="pvr pvr-pre-cockpit">
      <PreBack p={p} />
      <div className="pvr-pre-hero">
        <div>
          <span className="pvr-eyebrow">Ready to ride</span>
          <h1>{p.name}</h1>
          <dl className="pvr-strip pvr-strip--plain">
            <Stat k="Time" v={p.duration ?? DASH} />
            <Stat k="Load" v={p.load === null ? DASH : String(p.load)} />
            <Stat k="FTP" v={p.ftp === null ? DASH : String(p.ftp)} unit="W" />
          </dl>
          <Start p={p} className="pvr-start-giant" />
          <PreNote p={p} />
        </div>
        <div>{p.graph}</div>
      </div>
      <dl className="pvr-strip">
        {p.devices.map((d) => (
          <Stat key={d.label} k={d.label} v={deviceText(d)} />
        ))}
      </dl>
      <DeviceActions p={p} />
      {p.simulator}
    </section>
  );
}

// paper: a checklist table, Start under it.
function PreLog(p: ProtoPreRideProps) {
  const zoneText = p.zones
    .map(({ zone, seconds }) => `${zone.id} ${formatDuration(seconds)}`)
    .join(", ");
  return (
    <section className="pvr pvr-log">
      <header className="pvr-log__top">
        <PreBack p={p} />
        <h1>{p.name}</h1>
      </header>
      <h2>Before you ride</h2>
      <table className="pvr-table pvr-check">
        <thead>
          <tr>
            <th aria-label="Ready" />
            <th>Item</th>
            <th>Status</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{p.duration ? "✓" : DASH}</td>
            <td>Workout</td>
            <td>
              {p.duration ?? DASH}
              {p.load === null ? "" : `, Load ${p.load}`}
            </td>
            <td>{zoneText || "Set your FTP to see Load and Zones."}</td>
          </tr>
          <tr>
            <td>{p.ftp === null ? DASH : "✓"}</td>
            <td>FTP</td>
            <td>{p.ftp === null ? "Not set" : `${p.ftp} W`}</td>
            <td />
          </tr>
          {p.devices.map((d) => (
            <tr key={d.label}>
              <td>{ok(d) ? "✓" : DASH}</td>
              <td>{d.label}</td>
              <td>{deviceText(d)}</td>
              <td>{d.hint ?? "Required."}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <DeviceActions p={p} />
      <div className="pvr-row pvr-pre-startrow">
        <Start p={p} />
      </div>
      <PreNote p={p} />
      <h2>Profile</h2>
      {p.graph}
      {p.simulator}
    </section>
  );
}

// velodrome: everything is a tile; zones are colour tiles; Start is the accent tile.
function PreBoard(p: ProtoPreRideProps) {
  return (
    <section className="pvr pvr-board">
      <header className="pvr-board__top">
        <PreBack p={p} />
        <b>{p.name}</b>
      </header>
      <div className="pvr-band">{p.graph}</div>
      <div className="pvr-tiles pvr-tiles--small">
        <Tile k="Time" v={p.duration ?? DASH} />
        <Tile k="Load" v={p.load === null ? DASH : String(p.load)} />
        {p.zones.map(({ zone, seconds }) => (
          <Tile
            key={zone.id}
            k={`${zone.id} ${zone.name}`}
            v={formatDuration(seconds)}
            className="pvr-tile--zone"
            zone={zone}
          />
        ))}
      </div>
      <div className="pvr-tiles pvr-tiles--pre">
        {p.devices.map((d) => (
          <div
            key={d.label}
            className={
              ok(d) ? "pvr-tile pvr-tile--ok" : "pvr-tile pvr-tile--off"
            }
          >
            <span className="pvr-tile__k">{d.label}</span>
            <b className="pvr-tile__status">{d.status}</b>
            <span className="pvr-tile__sub">
              {d.name ?? d.hint ?? "Required."}
            </span>
          </div>
        ))}
        <button
          type="button"
          className="pvr-tile pvr-tile--start"
          disabled={p.blocker !== null}
          aria-describedby="pvr-preride-note"
          onClick={p.onStart}
        >
          <span className="pvr-tile__k">Go</span>
          <b>Start Ride</b>
        </button>
      </div>
      <PreNote p={p} />
      <DeviceActions p={p} />
      {p.simulator}
    </section>
  );
}

// studio: left = devices and Start, right = the Workout.
function PreSplit(p: ProtoPreRideProps) {
  return (
    <section className="pvr pvr-split">
      <header className="pvr-split__toolbar">
        <PreBack p={p} />
        <b>{p.name}</b>
      </header>
      <div className="pvr-split__body">
        <aside className="pvr-split__nums">
          <span className="pvr-eyebrow">Devices</span>
          <ul className="pvr-devlist">
            {p.devices.map((d) => (
              <li key={d.label} data-ok={ok(d)}>
                <b>{d.label}</b>
                <span>{deviceText(d)}</span>
                {d.hint ? <small>{d.hint}</small> : null}
              </li>
            ))}
          </ul>
          <DeviceActions p={p} />
          <Start p={p} className="btn--block" />
          <PreNote p={p} />
        </aside>
        <article className="pvr-split__main">
          <span className="pvr-eyebrow">Workout</span>
          <h1>{p.name}</h1>
          <dl className="pvr-strip pvr-strip--plain">
            <Stat k="Time" v={p.duration ?? DASH} />
            <Stat k="Load" v={p.load === null ? DASH : String(p.load)} />
            {p.zones.map(({ zone, seconds }) => (
              <Stat key={zone.id} k={zone.id} v={formatDuration(seconds)} />
            ))}
          </dl>
          {p.graph}
          {p.simulator}
        </article>
      </div>
    </section>
  );
}

export function PrototypePreRide(p: ProtoPreRideProps) {
  if (p.variant === "night") return <PreCockpit {...p} />;
  if (p.variant === "paper") return <PreLog {...p} />;
  if (p.variant === "velodrome") return <PreBoard {...p} />;
  return <PreSplit {...p} />;
}
