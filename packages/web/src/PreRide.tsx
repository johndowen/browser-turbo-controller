// biome-ignore-all lint/complexity/useOptionalChain: existing explicit checks; separate cleanup
import {
  calculate,
  type Device,
  parseWorkout,
  planWorkout,
  type Turbo,
  ZONES,
} from "@turbo/core";
import { type ReactNode, useMemo } from "react";
import { formatDuration } from "./format.js";
import { Icon, type IconName } from "./icons.js";
import type { Simulation } from "./RideScreen.js";
import { WorkoutGraph } from "./WorkoutGraph.js";
import { bluetoothSupported, bluetoothUnsupported } from "./webBluetooth.js";
import "./preRide.css";

export const SPEEDS = [0, 1, 10, 60] as const;
export type Speed = (typeof SPEEDS)[number];

export type DeviceKind = "turbo" | "strap" | "meter";

export interface PreRideProps {
  readonly name: string;
  readonly text: string;
  readonly ftp: number | null;
  readonly sim: Simulation;
  readonly realTurbo: Turbo | null;
  readonly realStrap: Device | null;
  readonly powerMeter: Device | null;
  /** The device currently being chosen in the browser's Bluetooth chooser. */
  readonly connecting: DeviceKind | null;
  readonly useSimulated: boolean;
  readonly speed: Speed;
  readonly message: { text: string; bad: boolean } | null;
  readonly onBack: () => void;
  readonly onPair: (kind: DeviceKind) => void;
  readonly onUnpair: (kind: DeviceKind) => void;
  readonly onUseSimulated: () => void;
  readonly onStart: () => void;
  readonly onSpeed: (speed: Speed) => void;
  readonly onSkip: (seconds: number) => void;
  /** Runs a change to a simulated device and reports it. */
  readonly onDevice: (label: string, change: () => void) => void;
}

/** Why Start Ride is not available yet, or null when it is. */
export function startBlocker(
  realTurbo: Turbo | null,
  useSimulated: boolean,
): string | null {
  return realTurbo || useSimulated
    ? null
    : "Pair a Turbo or use the simulated Turbo to start.";
}

/**
 * The screen before a Ride starts: the Workout, the devices to pair, a single
 * Start Ride button and, only for the simulated Turbo, a collapsed developer
 * Simulator section.
 */
export function PreRide(p: PreRideProps) {
  const parsed = useMemo(() => parseWorkout(p.text), [p.text]);
  const plan = useMemo(
    () => (parsed.ok ? planWorkout(parsed.workout, p.ftp) : null),
    [parsed, p.ftp],
  );
  const stats = useMemo(() => {
    if (!plan) return null;
    if (plan.watts && p.ftp !== null) return calculate(plan.watts, p.ftp);
    if (plan.percent) return calculate(plan.percent, 100);
    return null;
  }, [plan, p.ftp]);

  const blocker = startBlocker(p.realTurbo, p.useSimulated);
  const supported = bluetoothSupported();
  const zones = stats
    ? ZONES.map((zone, i) => ({
        zone,
        seconds: stats.zoneSeconds[i] ?? 0,
      })).filter((z) => z.seconds > 0)
    : [];

  const pairedDevices: Record<DeviceKind, Device | null> = {
    turbo: p.realTurbo,
    strap: p.realStrap,
    meter: p.powerMeter,
  };

  const status = (kind: DeviceKind): string => {
    const device = pairedDevices[kind];
    if (p.connecting === kind) return "Connecting";
    if (!device)
      return kind === "turbo" && p.useSimulated ? "Simulated" : "Not paired";
    return device.connected ? "Paired" : "Dropped";
  };

  const row = (
    kind: DeviceKind,
    icon: IconName,
    label: string,
    hint?: string,
  ): ReactNode => {
    const device = pairedDevices[kind];
    const paired = device !== null;
    const name = device?.name;
    return (
      <li className="preride-device">
        <span className="preride-device__icon">
          <Icon name={icon} />
        </span>
        <div className="preride-device__text">
          <b>{label}</b>
          <span className="preride-device__status" data-status={status(kind)}>
            {status(kind)}
            {name ? `: ${name}` : ""}
          </span>
          {hint ? <span className="preride-hint">{hint}</span> : null}
        </div>
        {supported ? (
          <div className="preride-device__actions">
            <button
              type="button"
              disabled={p.connecting !== null}
              onClick={() => p.onPair(kind)}
            >
              {paired ? "Pair a different one" : "Pair"}
            </button>
            {paired ? (
              <button type="button" onClick={() => p.onUnpair(kind)}>
                Unpair
              </button>
            ) : null}
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <section className="preride">
      <div className="preride-head">
        <button type="button" className="btn" onClick={p.onBack}>
          <Icon name="back" />
          Back
        </button>
        <h1 className="preride-title">{p.name}</h1>
      </div>

      <div className="card preride-workout">
        {plan && plan.percent ? (
          <WorkoutGraph plan={plan} percent={plan.percent} ftp={p.ftp} />
        ) : null}
        {stats ? (
          <p className="preride-summary">
            <span>{formatDuration(stats.durationSeconds)}</span>
            <span>Load {Math.round(stats.load)}</span>
            {zones.length > 0 ? (
              <span className="preride-zones">
                {zones.map(({ zone, seconds }) => (
                  <span key={zone.id}>
                    {zone.id} {formatDuration(seconds)}
                  </span>
                ))}
              </span>
            ) : null}
          </p>
        ) : plan ? (
          <p className="preride-summary">
            {formatDuration(plan.durationSeconds)}. Set your FTP to see Load and
            Zones.
          </p>
        ) : null}
      </div>

      <div className="card preride-devices">
        <h2>Devices</h2>
        {supported ? null : (
          <p role="note" className="preride-hint">
            {bluetoothUnsupported}
          </p>
        )}
        <ul>
          {row("turbo", "turbo", "Turbo")}
          {row("strap", "heart", "Heart-rate strap", "Optional.")}
          {row(
            "meter",
            "powerMeter",
            "Power meter",
            "Optional. Overrides Turbo power.",
          )}
        </ul>
        {p.realTurbo ? null : (
          <button
            type="button"
            className="btn"
            aria-pressed={p.useSimulated}
            onClick={p.onUseSimulated}
          >
            Use simulated Turbo
          </button>
        )}
      </div>

      <div className="preride-start">
        <button
          type="button"
          className="btn btn--primary"
          disabled={blocker !== null}
          aria-describedby="preride-note"
          onClick={p.onStart}
        >
          <Icon name="play" />
          Start Ride
        </button>
        <p id="preride-note" className="preride-hint">
          {blocker ?? "The Ride starts Paused until you start pedalling."}
        </p>
        {p.message ? (
          <p
            role={p.message.bad ? "alert" : "status"}
            className={p.message.bad ? "ride-message-bad" : "ride-message"}
          >
            {p.message.text}
          </p>
        ) : null}
      </div>

      {p.realTurbo || !p.useSimulated ? null : (
        <Simulator
          sim={p.sim}
          speed={p.speed}
          turboSimulated
          onSpeed={p.onSpeed}
          onSkip={p.onSkip}
          onDevice={p.onDevice}
        />
      )}
    </section>
  );
}

export interface SimulatorProps {
  readonly sim: Simulation;
  readonly speed: Speed;
  /** False when a real Turbo is paired: only the simulated heart-rate strap is left to control. */
  readonly turboSimulated: boolean;
  readonly onSpeed: (speed: Speed) => void;
  readonly onSkip: (seconds: number) => void;
  readonly onDevice: (label: string, change: () => void) => void;
  /** During a Ride: the open panel floats above the bottom menu so the Ride screen never grows or scrolls. */
  readonly overlay?: boolean;
}

/** The collapsed developer section that controls the simulated Turbo and heart-rate strap, before and during a Ride. */
export function Simulator(p: SimulatorProps) {
  const { sim } = p;
  return (
    <details
      className={
        p.overlay ? "card preride-sim preride-sim--overlay" : "card preride-sim"
      }
    >
      <summary>
        Simulator <span className="preride-badge">developer tool</span>
      </summary>
      <div className="preride-sim__body">
        {p.turboSimulated ? (
          <>
            <div role="radiogroup" aria-label="Simulated time">
              {SPEEDS.map((s) => (
                <label key={s} className="ride-speed">
                  <input
                    type="radio"
                    name="speed"
                    checked={p.speed === s}
                    onChange={() => p.onSpeed(s)}
                  />{" "}
                  {s === 0 ? "Stopped" : `${s}x`}
                </label>
              ))}
              <button type="button" onClick={() => p.onSkip(60)}>
                +1 min
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                p.onDevice(
                  sim.turbo.pedalling
                    ? "Rider stopped pedalling"
                    : "Rider is pedalling",
                  () => sim.turbo.setPedalling(!sim.turbo.pedalling),
                )
              }
            >
              {sim.turbo.pedalling ? "Stop pedalling" : "Start pedalling"}
            </button>
            <label>
              <input
                type="checkbox"
                onChange={(e) =>
                  sim.turbo.setNoise(e.target.checked ? 0.08 : 0)
                }
              />{" "}
              Noisy power
            </label>
            {sim.turbo.connected ? (
              <button
                type="button"
                onClick={() => p.onDevice("Turbo disconnected", sim.turbo.drop)}
              >
                Drop Turbo
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  p.onDevice("Turbo reconnected", sim.turbo.reconnect)
                }
              >
                Reconnect Turbo
              </button>
            )}
          </>
        ) : null}
        {sim.strap.connected ? (
          <button
            type="button"
            onClick={() =>
              p.onDevice("Heart-rate strap dropped", sim.strap.drop)
            }
          >
            Drop heart-rate strap
          </button>
        ) : (
          <button
            type="button"
            onClick={() =>
              p.onDevice("Heart-rate strap returned", sim.strap.reconnect)
            }
          >
            Reconnect heart-rate strap
          </button>
        )}
      </div>
    </details>
  );
}
