// biome-ignore-all lint/complexity/useOptionalChain: existing explicit checks; separate cleanup
import {
  calculate,
  type Device,
  type DeviceKind,
  type DeviceState,
  type KnownDevice,
  parseWorkout,
  planWorkout,
  type Turbo,
  ZONES,
} from "@turbo/core";
import { type ReactNode, useMemo, useState } from "react";
import { Button, Card, Notice } from "./components.js";
import { formatDuration } from "./format.js";
import { Icon, type IconName } from "./icons.js";
import { PreRideMusic, type PreRideMusicProps } from "./PreRideMusic.js";
import { heartRateWarnings } from "./preRideHeartRate.js";
import type { Simulation } from "./RideScreen.js";
import { rideStrap } from "./rideStrap.js";
import { WorkoutGraph } from "./WorkoutGraph.js";
import { bluetoothSupported, bluetoothUnsupported } from "./webBluetooth.js";
import "./preRide.css";

const KINDS: readonly DeviceKind[] = ["turbo", "strap", "meter"];

const SPEEDS = [0, 1, 10, 60] as const;
export type Speed = (typeof SPEEDS)[number];

export interface PreRideProps {
  readonly name: string;
  readonly text: string;
  readonly rebuilt?: boolean | undefined;
  readonly smoothing?:
    | {
        readonly seconds: number;
        readonly choices: readonly number[];
        readonly onPick: (seconds: number) => void;
      }
    | undefined;
  readonly ftp: number | null;
  readonly thresholdHeartRate?: number | null;
  readonly sim: Simulation;
  readonly realTurbo: Turbo | null;
  readonly realStrap: Device | null;
  readonly powerMeter: Device | null;
  readonly useSimulated: boolean;
  readonly deviceState: (kind: DeviceKind) => DeviceState;
  readonly adapterUnavailable?: boolean;
  readonly music?: PreRideMusicProps | undefined;
  readonly speed: Speed;
  readonly message: { text: string; bad: boolean } | null;
  readonly onBack: () => void;
  readonly onOpenDevices: () => void;
  readonly onUseSimulated: () => void;
  readonly onStart: () => void;
  readonly onSpeed: (speed: Speed) => void;
  readonly onSkip: (seconds: number) => void;
  readonly onDevice: (label: string, change: () => void) => void;
  readonly known?: ((kind: DeviceKind) => readonly KnownDevice[]) | undefined;
  readonly onPair?: (
    kind: DeviceKind,
  ) => Promise<{ ok: boolean; message?: string }>;
}

export function startBlocker(
  realTurbo: Turbo | null,
  useSimulated: boolean,
): string | null {
  return realTurbo || useSimulated
    ? null
    : "Connect a Turbo on the Devices tab or use the simulated Turbo to start.";
}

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

  const warnings = heartRateWarnings(
    p.text,
    p.thresholdHeartRate ?? null,
    rideStrap(p.realStrap, p.useSimulated, p.sim.strap)?.connected === true,
  );
  const blocker = startBlocker(p.realTurbo, p.useSimulated);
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

  const [pairing, setPairing] = useState<DeviceKind | null>(null);
  const [pairErrors, setPairErrors] = useState<
    Partial<Record<DeviceKind, string>>
  >({});
  const pair = async (kind: DeviceKind) => {
    if (!p.onPair) return;
    setPairing(kind);
    setPairErrors((all) => ({ ...all, [kind]: undefined }));
    try {
      const result = await p.onPair(kind);
      if (!result.ok)
        setPairErrors((all) => ({
          ...all,
          [kind]: result.message ?? "Could not pair.",
        }));
    } finally {
      setPairing(null);
    }
  };

  const anyDeviceMissing = KINDS.some((k) => p.deviceState(k) !== "connected");

  const status = (kind: DeviceKind): string => {
    const state = p.deviceState(kind);
    if (state === "none")
      return kind === "turbo" && p.useSimulated ? "Simulated" : "Not connected";
    return state === "connected" ? "Connected" : "Dropped";
  };

  const pairLabel = (kind: DeviceKind): string => {
    const latest = [...(p.known?.(kind) ?? [])].sort(
      (a, b) => b.lastUsed - a.lastUsed,
    )[0];
    return latest ? `Reconnect ${latest.name}` : "Pair";
  };

  const row = (
    kind: DeviceKind,
    icon: IconName,
    label: string,
    hint?: string,
  ): ReactNode => {
    const device = pairedDevices[kind];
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
          {pairErrors[kind] ? (
            <span role="alert" className="preride-device__status">
              {pairErrors[kind]}
            </span>
          ) : null}
        </div>
        {p.onPair && p.deviceState(kind) !== "connected" ? (
          <Button
            disabled={pairing !== null || !bluetoothSupported()}
            onClick={() => void pair(kind)}
          >
            {pairing === kind ? "Pairing…" : pairLabel(kind)}
          </Button>
        ) : null}
      </li>
    );
  };

  return (
    <section className="preride">
      <div className="preride-head">
        <Button onClick={p.onBack}>
          <Icon name="back" />
          Back
        </Button>
        <h1 className="preride-title">{p.name}</h1>
      </div>

      <Card className="preride-workout">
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
        {p.rebuilt && plan ? (
          <>
            <p className="preride-rebuilt">
              Rebuilt from the power recorded on this Ride.
            </p>
            {p.smoothing ? (
              <fieldset className="preride-smoothing">
                <legend>Smoothing</legend>
                {p.smoothing.choices.map((choice) => (
                  <label key={choice}>
                    <input
                      type="radio"
                      name="smoothing"
                      value={String(choice)}
                      checked={choice === p.smoothing?.seconds}
                      onChange={() => p.smoothing?.onPick(choice)}
                    />
                    {`${choice}\u00a0s`}
                  </label>
                ))}
              </fieldset>
            ) : null}
            <ol className="preride-steps" aria-label="Steps">
              {plan.steps
                .map((step, index) => ({ step, key: index }))
                .map(({ step, key }) => (
                  <li key={key}>
                    {step.target.kind === "ramp"
                      ? `${formatDuration(step.durationSeconds)} from ${step.target.from}% to ${step.target.to}% of FTP`
                      : `${formatDuration(step.durationSeconds)} at ${step.target.value}% of FTP`}
                  </li>
                ))}
            </ol>
          </>
        ) : null}
      </Card>

      <Card className="preride-devices">
        <h2>Devices</h2>
        {p.adapterUnavailable ? (
          <p role="alert" className="preride-device__status">
            Bluetooth isn't responding.
          </p>
        ) : null}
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
        {anyDeviceMissing || p.adapterUnavailable ? (
          <Button onClick={p.onOpenDevices}>Open Devices</Button>
        ) : null}
        {p.realTurbo || p.useSimulated || bluetoothSupported() ? null : (
          <p className="preride-hint">{bluetoothUnsupported}</p>
        )}
        {p.realTurbo ? null : (
          <Button aria-pressed={p.useSimulated} onClick={p.onUseSimulated}>
            Use simulated Turbo
          </Button>
        )}
      </Card>

      {warnings.map((w) => (
        <Notice key={w}>{w}</Notice>
      ))}

      {p.music ? <PreRideMusic {...p.music} /> : null}

      <div className="preride-start">
        <Button
          variant="primary"
          disabled={blocker !== null || p.music?.busy === true}
          aria-describedby="preride-note"
          onClick={p.onStart}
        >
          <Icon name="play" />
          Start Ride
        </Button>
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
  readonly turboSimulated: boolean;
  readonly onSpeed: (speed: Speed) => void;
  readonly onSkip: (seconds: number) => void;
  readonly onJumpBeforeStep?: () => void;
  readonly onDevice: (label: string, change: () => void) => void;
  readonly overlay?: boolean;
}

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
              <Button onClick={() => p.onSkip(60)}>+1 min</Button>
              {p.onJumpBeforeStep ? (
                <Button onClick={p.onJumpBeforeStep}>
                  Jump to 6 seconds before the next Step
                </Button>
              ) : null}
            </div>
            <Button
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
            </Button>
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
              <Button
                onClick={() => p.onDevice("Turbo disconnected", sim.turbo.drop)}
              >
                Drop Turbo
              </Button>
            ) : (
              <Button
                onClick={() =>
                  p.onDevice("Turbo reconnected", sim.turbo.reconnect)
                }
              >
                Reconnect Turbo
              </Button>
            )}
          </>
        ) : null}
        {sim.strap.connected ? (
          <Button
            onClick={() =>
              p.onDevice("Heart-rate strap dropped", sim.strap.drop)
            }
          >
            Drop heart-rate strap
          </Button>
        ) : (
          <Button
            onClick={() =>
              p.onDevice("Heart-rate strap returned", sim.strap.reconnect)
            }
          >
            Reconnect heart-rate strap
          </Button>
        )}
      </div>
    </details>
  );
}
