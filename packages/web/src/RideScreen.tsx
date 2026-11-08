import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";
import {
  MAX_INTENSITY_ADJUSTMENT,
  Ride,
  ZONES,
  focusWarning,
  liveStats,
  simulatedHeartRateStrap,
  simulatedTurbo,
  targetPower,
  zoneOf,
  type ActionResult,
  type Device,
  type Gap,
  type RideFileStore,
  type RideState,
  type Turbo,
} from "@turbo/core";
import { pairHeartRateStrap, pairPowerMeter, pairTurbo } from "./webBluetooth.js";
import { askConfirm, useBack, useRideRemote } from "./remoteNavigation.js";
import { formatClock } from "./format.js";
import { arcFraction, onZoneColour, RING_SWEEP_DEGREES, targetAngle } from "./dial.js";
import "./ride.css";
import { PreRide, SPEEDS, type DeviceKind, type Speed } from "./PreRide.js";
import { LapTable } from "./LapTable.js";
import { Icon } from "./icons.js";
import { WorkoutGraph, stepName } from "./WorkoutGraph.js";
import { useScreenWakeLock, useTabInFront } from "./rideTiming.js";

export type Simulation = ReturnType<typeof createSimulation>;

/**
 * The simulated devices and the clock that drives them, created once per Ride
 * screen. The clock follows real time scaled by the chosen speed, so a
 * throttled tab only delays ticks and the Ride catches up from timestamps. It
 * starts no earlier than `start`, so a recovered Ride that was ridden at
 * simulated speed never sees time run backwards.
 */
export function createSimulation(start = Date.now()) {
  let base = Math.max(start, Date.now());
  let realBase = Date.now();
  let speed = 1;
  const now = () => base + (Date.now() - realBase) * speed;
  return {
    turbo: simulatedTurbo(),
    strap: simulatedHeartRateStrap(90),
    clock: { now },
    setSpeed(next: number) {
      base = now();
      realBase = Date.now();
      speed = next;
    },
    /** Jumps simulated time forward. */
    skip: (ms: number) => void (base += ms),
    heartRate: 90,
    heartRateAt: now(),
  };
}

function status(state: RideState): string {
  switch (state.phase) {
    case "waiting":
      return "Paused: start pedalling to begin the Workout";
    case "riding":
      return "Riding the Workout";
    case "paused":
      return state.pauseReason === "turbo-disconnected"
        ? "Paused: the Turbo disconnected"
        : state.pauseReason === "crash-recovery"
          ? state.turbo === "connected"
            ? "Paused: recovered after a crash. Resume when you are ready"
            : "Paused: recovered after a crash. Pair the Turbo before you Resume"
          : "Paused";
    case "cooldown":
      return "Cool-down: the Workout is over, keep spinning and press Finish when done";
    case "finished":
      return "Finished";
  }
}

export interface RideScreenProps {
  /** The Workout to start, or a Ride recovered after a crash with the simulation that drives its clock. */
  readonly source: { readonly kind: "new"; readonly name: string; readonly text: string } | { readonly kind: "recovered"; readonly ride: Ride; readonly sim: Simulation };
  readonly ftp: number | null;
  readonly riderWeight: number;
  readonly rideFiles: RideFileStore;
  readonly onClose: () => void;
}

/**
 * Riding a Workout against the simulated Turbo. A time control drives the
 * simulated clock, and the simulated Rider can pedal, add noise, or have the
 * Turbo and heart-rate strap drop out. Every line of the Ride File is stored
 * as it is written, so a crash can be Resumed.
 */
export function RideScreen({ source, ftp, riderWeight, rideFiles, onClose }: RideScreenProps) {
  const sim = useRef(source.kind === "recovered" ? source.sim : createSimulation()).current;
  const [ride, setRide] = useState<Ride | null>(source.kind === "recovered" ? source.ride : null);
  const [realTurbo, setRealTurbo] = useState<Turbo | null>(null);
  const turbo: Turbo = realTurbo ?? sim.turbo;
  const [realStrap, setRealStrap] = useState<Device | null>(null);
  const [powerMeter, setPowerMeter] = useState<Device | null>(null);
  const [useSimulated, setUseSimulated] = useState(false);
  const [connecting, setConnecting] = useState<DeviceKind | null>(null);
  const [discarded, setDiscarded] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  const update = () => {
    const now = sim.clock.now();
    const seconds = Math.max(0, (now - sim.heartRateAt) / 1000);
    sim.heartRateAt = now;
    const power = turbo.reading().power ?? 0;
    const goal = 90 + 70 * Math.min(1.5, ftp ? power / ftp : 0);
    sim.heartRate += (goal - sim.heartRate) * (1 - 0.92 ** seconds);
    sim.strap.setHeartRate(Math.round(sim.heartRate));
    ride?.tick();
  };

  useEffect(() => {
    if (speed === 0 || discarded) return;
    const id = window.setInterval(() => {
      update();
      refresh();
    }, 250);
    return () => window.clearInterval(id);
  });

  const changeSpeed = (next: Speed) => {
    sim.setSpeed(next);
    setSpeed(next);
  };

  const run = (seconds: number) => {
    sim.skip(seconds * 1000);
    update();
    refresh();
  };

  const act = (label: string, result: ActionResult) => {
    setMessage(result.ok ? { text: label, bad: false } : { text: result.message, bad: true });
    refresh();
  };

  const device = (label: string, change: () => void) => {
    change();
    setMessage({ text: label, bad: false });
    refresh();
  };

  const start = () => {
    if (source.kind !== "new") return;
    const result = Ride.start({
      name: source.name,
      text: source.text,
      ftp,
      riderWeight,
      turbo,
      heartRateStrap: realStrap ?? sim.strap,
      powerMeter,
      clock: sim.clock,
      file: rideFiles.file(crypto.randomUUID()),
    });
    if (result.ok) {
      setRide(result.ride);
      setMessage({ text: "Ride started. It is Paused until you start pedalling.", bad: false });
    } else {
      setMessage({ text: result.message, bad: true });
    }
  };

  const pairDevice = async (kind: DeviceKind) => {
    const label = kind === "turbo" ? "Turbo" : kind === "strap" ? "heart-rate strap" : "power meter";
    setConnecting(kind);
    setMessage({ text: `Choose your ${label} in the browser's Bluetooth chooser…`, bad: false });
    try {
      if (kind === "turbo") {
        const result = await pairTurbo((text) => setMessage({ text, bad: true }));
        if (result.ok) {
          setRealTurbo(result.turbo);
          setMessage({ text: `Paired ${result.turbo.name}.`, bad: false });
        } else {
          setMessage({ text: result.message, bad: true });
        }
        return;
      }
      const result = await (kind === "strap" ? pairHeartRateStrap() : pairPowerMeter());
      if (result.ok) {
        (kind === "strap" ? setRealStrap : setPowerMeter)(result.sensor);
        setMessage({ text: `Paired ${result.sensor.name}.`, bad: false });
      } else {
        setMessage({ text: result.message, bad: true });
      }
    } finally {
      setConnecting(null);
    }
  };

  const unpair = (kind: DeviceKind) => {
    (kind === "turbo" ? setRealTurbo : kind === "strap" ? setRealStrap : setPowerMeter)(null);
    setMessage(null);
  };

  const discard = async () => {
    if (!ride || !(await askConfirm("Discard this Ride? Its Ride File will be deleted and cannot be recovered."))) return;
    ride.discard();
    setDiscarded(true);
    setMessage({ text: "Ride discarded.", bad: false });
  };

  const close = async () => {
    const inProgress = ride && !discarded && ride.state.phase !== "finished";
    if (inProgress) {
      if (!(await askConfirm("Leave and discard the Ride in progress?"))) return;
      ride.discard();
    }
    onClose();
  };

  useBack(() => void close());
  useRideRemote(discarded ? null : ride, (result) => {
    setMessage(result.ok ? null : { text: result.message, bad: true });
    refresh();
  });
  const state = ride?.state;
  const over = !state || discarded || state.phase === "finished";
  const phase = !state || discarded ? null : state.phase;
  const [wakeLockProblem, setWakeLockProblem] = useState<string | null>(null);
  useScreenWakeLock(phase, setWakeLockProblem);
  const background = focusWarning(phase, useTabInFront());

  if (!ride && source.kind === "new") {
    return (
      <PreRide
        name={source.name}
        text={source.text}
        ftp={ftp}
        sim={sim}
        realTurbo={realTurbo}
        realStrap={realStrap}
        powerMeter={powerMeter}
        connecting={connecting}
        useSimulated={useSimulated}
        speed={speed}
        message={message}
        onBack={() => void close()}
        onPair={(kind) => void pairDevice(kind)}
        onUnpair={unpair}
        onUseSimulated={() => setUseSimulated(true)}
        onStart={start}
        onSpeed={changeSpeed}
        onSkip={run}
        onDevice={device}
      />
    );
  }

  return (
    <section className="ride-screen">
      <p className="ride-title">
        <button type="button" onClick={() => void close()}>
          <Icon name="back" />
          Back to Library
        </button>
        <b className="ride-title-name">Ride: {state?.name ?? (source.kind === "new" ? source.name : "")}</b>
      </p>

      {background || wakeLockProblem ? (
        <p role="status" className="ride-notice">
          {[background, wakeLockProblem].filter(Boolean).join(" ")}
        </p>
      ) : null}

      <div className="ride-layout">
        <div className="ride-controls">
          <Group title="Rider">
            {!ride ? null : (
              <>
                <button type="button" disabled={over} onClick={() => act("Paused", ride.pause())}>
                  <Icon name="pause" />
                  Pause
                </button>
                <button type="button" disabled={over} onClick={() => act("Resumed", ride.resume())}>
                  <Icon name="play" />
                  Resume
                </button>
                <button type="button" disabled={over} onClick={() => act("Intensity lowered", ride.adjust(-1))}>
                  <Icon name="minus" />
                  -1%
                </button>
                <button type="button" disabled={over} onClick={() => act("Intensity raised", ride.adjust(1))}>
                  <Icon name="plus" />
                  +1%
                </button>
                <button type="button" disabled={over} onClick={() => act("Step skipped", ride.skip())}>
                  <Icon name="skip" />
                  Skip Step
                </button>
                <button type="button" disabled={over} onClick={() => act("Lap added", ride.lap())}>
                  <Icon name="lap" />
                  Lap
                </button>
                <button type="button" disabled={over} onClick={() => act("Ride finished and kept", ride.finish())}>
                  <Icon name="finish" />
                  Finish
                </button>
                <button type="button" className="btn-danger" disabled={discarded} onClick={() => void discard()}>
                  <Icon name="trash" />
                  Discard…
                </button>
              </>
            )}
          </Group>

          {realTurbo ? null : <Group title="Simulated time">
            {SPEEDS.map((s) => (
              <label key={s} className="ride-speed">
                <input type="radio" name="speed" checked={speed === s} onChange={() => changeSpeed(s)} />{" "}
                {s === 0 ? "Stopped" : `${s}x`}
              </label>
            ))}
            <button type="button" onClick={() => run(60)} disabled={discarded}>
              +1 min
            </button>
          </Group>}

          {ride && !over && (state!.turbo === "dropped" && turbo.connected || state!.heartRate === "dropped" && sim.strap.connected) ? (
            <Group title="Pairing">
              {state!.turbo === "dropped" && turbo.connected ? (
                <button type="button" onClick={() => act("Turbo paired. It holds the low default until you Resume.", ride.pairTurbo(turbo))}>
                  Pair Turbo
                </button>
              ) : null}
              {state!.heartRate === "dropped" && sim.strap.connected ? (
                <button type="button" onClick={() => act("Heart-rate strap paired", ride.pairHeartRateStrap(sim.strap))}>
                  Pair heart-rate strap
                </button>
              ) : null}
            </Group>
          ) : null}

          <Group title={realTurbo ? "Simulated heart-rate strap" : "Simulated Rider and devices"}>
            {realTurbo ? null : <><button type="button" onClick={() => device(sim.turbo.pedalling ? "Rider stopped pedalling" : "Rider is pedalling", () => sim.turbo.setPedalling(!sim.turbo.pedalling))}>
              {sim.turbo.pedalling ? "Stop pedalling" : "Start pedalling"}
            </button>
            <label>
              <input
                type="checkbox"
                onChange={(e) => sim.turbo.setNoise(e.target.checked ? 0.08 : 0)}
              />{" "}
              Noisy power
            </label>
            <br /></>}
            {realTurbo ? null : sim.turbo.connected ? (
              <button type="button" onClick={() => device("Turbo disconnected", sim.turbo.drop)}>
                Drop Turbo
              </button>
            ) : (
              <button type="button" onClick={() => device("Turbo reconnected", sim.turbo.reconnect)}>
                Reconnect Turbo
              </button>
            )}
            {sim.strap.connected ? (
              <button type="button" onClick={() => device("Heart-rate strap dropped", sim.strap.drop)}>
                Drop heart-rate strap
              </button>
            ) : (
              <button type="button" onClick={() => device("Heart-rate strap returned", sim.strap.reconnect)}>
                Reconnect heart-rate strap
              </button>
            )}
          </Group>

          {message ? (
            <p role={message.bad ? "alert" : "status"} className={message.bad ? "ride-message-bad" : "ride-message"}>
              {message.text}
            </p>
          ) : null}
        </div>

        <div className="ride-main">
          {state ? <RideStatus ride={ride!} state={state} discarded={discarded} /> : <p>Press Start Ride to pair the simulated Turbo and begin.</p>}
          {state && state.plan.percent ? (
            <WorkoutGraph
              plan={state.plan}
              percent={state.plan.percent}
              ftp={state.ftp}
              ride={{ samples: state.samples, playhead: state.workoutSeconds + state.cooldownSeconds }}
            />
          ) : null}
          {state ? <LapTable state={state} /> : null}
        </div>
      </div>
    </section>
  );
}

function RideStatus({ ride, state, discarded }: { ride: Ride; state: RideState; discarded: boolean }) {
  const total = state.plan.durationSeconds;
  const inWorkout = state.workoutSeconds < total && state.phase !== "finished";
  const step = state.plan.steps[state.plan.stepAt[Math.min(state.workoutSeconds, total - 1)]!]!;
  const remaining = step.startSeconds + step.durationSeconds - state.workoutSeconds;
  const last = state.samples[state.samples.length - 1];
  const adjustment = `${state.adjustment > 0 ? "+" : ""}${state.adjustment}% (limit ${MAX_INTENSITY_ADJUSTMENT}%)`;

  return (
    <>
      <Readouts state={state} last={last} />
      <dl className="ride-card ride-details">
        <dt>State</dt>
        <dd className="ride-state">{discarded ? "Discarded" : status(state)}</dd>
        <dt>Workout clock</dt>
        <dd>
          {formatClock(state.workoutSeconds)} / {formatClock(total)}
          {state.cooldownSeconds > 0 ? ` + ${formatClock(state.cooldownSeconds)} cool-down` : ""}
        </dd>
        <dt>Current Step</dt>
        <dd>{inWorkout ? `${stepName(step)}, ${formatClock(remaining)} left` : "Cool-down"}</dd>
        <dt>Turbo target</dt>
        <dd>{ride.target} W</dd>
        <dt>Intensity</dt>
        <dd>{adjustment}</dd>
        <dt>Devices</dt>
        <dd>
          Turbo {state.turbo}, heart-rate strap {state.heartRate}
        </dd>
        <dt>Laps</dt>
        <dd>
          {state.laps.length} ({state.laps.filter((l) => l.skipped).length} skipped)
        </dd>
        <dt>Gaps</dt>
        <dd>
          {state.pauses.length === 0 ? "None" : (
            <ul className="ride-gaps">
              {state.pauses.map((gap, i) => (
                <li key={i}>{describeGap(gap)}</li>
              ))}
            </ul>
          )}
        </dd>
      </dl>
    </>
  );
}

const PLACEHOLDER = "–";

const RING_RADIUS = 90;
/** The fraction of the full circle the ring covers. */
const RING_SWEEP = RING_SWEEP_DEGREES / 360;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
/** The target marker is a tick across the ring at 0 degrees, rotated into place. */
const targetMarkerLine = { x1: 110 + RING_RADIUS - 15, x2: 110 + RING_RADIUS + 15, y1: 110, y2: 110 };

function Readouts({ state, last }: { state: RideState; last: RideState["samples"][number] | undefined }) {
  const live = liveStats(state);
  const power = last?.power ?? null;
  const percent = power === null ? 0 : (power / state.ftp) * 100;
  const zone = ZONES[zoneOf(percent)]!;
  const number = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? PLACEHOLDER : v.toFixed(digits));
  const pill = (label: string, value: string, unit: string) => (
    <div key={label} className="ride-pill">
      <span className="ride-pill-label">{label}</span>
      <b>{value}</b>
      <span className="ride-pill-unit">{value === PLACEHOLDER ? "" : unit}</span>
    </div>
  );
  const speedKmh = last?.speed == null ? null : last.speed * 3.6;
  const filled = arcFraction(power, state.ftp) * RING_SWEEP * RING_LENGTH;
  const inWorkout = state.workoutSeconds < state.plan.durationSeconds && state.phase !== "finished";
  const targetWatts = inWorkout && state.plan.watts ? targetPower({ ...state, phase: "riding" }) : null;
  const angle = targetAngle(targetWatts, state.ftp);
  const arc = (length: number) => `${length} ${RING_LENGTH}`;
  return (
    <div aria-label="Ride readouts" className="ride-readouts">
      <div className={state.phase === "finished" ? "ride-dial ride-dial-finished" : "ride-dial"}>
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <g transform="rotate(135 110 110)" fill="none" strokeWidth="16" strokeLinecap="round">
            <circle cx="110" cy="110" r={RING_RADIUS} stroke="var(--color-track)" strokeDasharray={arc(RING_SWEEP * RING_LENGTH)} />
            <circle cx="110" cy="110" r={RING_RADIUS} strokeOpacity={filled > 0 ? 1 : 0} stroke={zone.colour} strokeDasharray={arc(filled)} />
          </g>
          {angle === null ? null : (
            <g transform={`rotate(${angle} 110 110)`} data-testid="dial-target">
              <line {...targetMarkerLine} stroke="var(--color-bg)" strokeWidth="9" />
              <line {...targetMarkerLine} stroke="var(--color-text)" strokeWidth="4" />
            </g>
          )}
        </svg>
        <div className="ride-dial-text">
          <b aria-label="Power">{number(power)}</b>
          <span className="ride-dial-unit">{power === null ? "" : "W"}</span>
          {targetWatts === null ? null : <span className="ride-dial-target">Target {targetWatts} W</span>}
          {power === null ? null : (
            <ZonePill id={zone.id} name={zone.name} colour={zone.colour} />
          )}
        </div>
      </div>
      <div className="ride-pills">
        {pill("Heart rate", number(last?.heartRate), "bpm")}
        {pill("Cadence", number(last?.cadence), "rpm")}
        {pill("Speed", number(speedKmh, 1), "km/h")}
        {pill("Distance", state.distance > 0 || last?.distance != null ? (state.distance / 1000).toFixed(2) : PLACEHOLDER, "km")}
      </div>
      <div className="ride-pills">
        {pill("Average power", number(live.averagePower), "W")}
        {pill("Work", live.averagePower === null ? PLACEHOLDER : number(live.workKj), "kJ")}
        {pill("Intensity", `${state.adjustment > 0 ? "+" : ""}${state.adjustment}`, "%")}
      </div>
      <div className="ride-card ride-times">
        {pill("Elapsed", formatClock(live.elapsedSeconds), "")}
        {pill("To go", formatClock(live.remainingSeconds), "")}
        {pill("Load", number(live.load), live.plannedLoad === null ? "" : `of ${Math.round(live.plannedLoad)} planned`)}
      </div>
    </div>
  );
}

const GAP_REASONS: Record<Gap["reason"], string> = {
  rider: "Paused",
  "turbo-disconnected": "Turbo disconnected",
  "crash-recovery": "Crash",
};

function describeGap(gap: Gap): string {
  const seconds = (to: number) => formatClock((to - gap.from) / 1000);
  const length = gap.to === null ? "ongoing" : seconds(gap.to);
  const crash = gap.recoveredAt === undefined ? "" : `, ${seconds(gap.recoveredAt)} until recovery`;
  return `${GAP_REASONS[gap.reason]} at ${formatClock(gap.workoutSecond)}: ${length}${crash}`;
}

/** The Zone pill; its colours come from the Zone, so they are set as CSS custom properties from a ref. */
function ZonePill({ id, name, colour }: { id: string; name: string; colour: string }) {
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

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="ride-group">
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}
