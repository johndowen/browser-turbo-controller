import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import {
  MAX_INTENSITY_ADJUSTMENT,
  Ride,
  memoryRideFile,
  simulatedHeartRateStrap,
  simulatedTurbo,
  type ActionResult,
  type RideState,
  type StoredWorkout,
} from "@turbo/core";
import { formatClock } from "./format.js";
import { WorkoutGraph, stepName } from "./WorkoutGraph.js";

const SPEEDS = [0, 1, 10, 60] as const;
type Speed = (typeof SPEEDS)[number];

/** The simulated devices and the clock that drives them, created once per Ride screen. */
function createSimulation() {
  let now = Date.now();
  return {
    turbo: simulatedTurbo(),
    strap: simulatedHeartRateStrap(90),
    clock: { now: () => now },
    advance: () => (now += 1000),
    heartRate: 90,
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
          ? "Paused: recovered after a crash"
          : "Paused";
    case "cooldown":
      return "Cool-down: the Workout is over, keep spinning and press Finish when done";
    case "finished":
      return "Finished";
  }
}

/**
 * Riding a Workout against the simulated Turbo. A time control drives the
 * simulated clock, and the simulated Rider can pedal, add noise, or have the
 * Turbo and heart-rate strap drop out. The Ride File is kept in memory.
 */
export function RideScreen({ workout, ftp, onClose }: { workout: StoredWorkout; ftp: number | null; onClose: () => void }) {
  const sim = useRef(createSimulation()).current;
  const [ride, setRide] = useState<Ride | null>(null);
  const [discarded, setDiscarded] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  const second = () => {
    sim.advance();
    const power = sim.turbo.reading().power ?? 0;
    const goal = 90 + 70 * Math.min(1.5, ftp ? power / ftp : 0);
    sim.heartRate += (goal - sim.heartRate) * 0.08;
    sim.strap.setHeartRate(Math.round(sim.heartRate));
    ride?.tick();
  };

  useEffect(() => {
    if (speed === 0 || discarded) return;
    const id = window.setInterval(() => {
      second();
      refresh();
    }, 1000 / speed);
    return () => window.clearInterval(id);
  });

  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) second();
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
    const result = Ride.start({
      name: workout.name,
      text: workout.text,
      ftp,
      turbo: sim.turbo,
      heartRateStrap: sim.strap,
      clock: sim.clock,
      file: memoryRideFile(),
    });
    if (result.ok) {
      setRide(result.ride);
      setMessage({ text: "Ride started. It is Paused until you start pedalling.", bad: false });
    } else {
      setMessage({ text: result.message, bad: true });
    }
  };

  const discard = () => {
    if (!ride || !window.confirm("Discard this Ride? Its Ride File will be deleted and cannot be recovered.")) return;
    ride.discard();
    setDiscarded(true);
    setMessage({ text: "Ride discarded.", bad: false });
  };

  const close = () => {
    const inProgress = ride && !discarded && ride.state.phase !== "finished";
    if (inProgress) {
      if (!window.confirm("Leave and discard the Ride in progress?")) return;
      ride.discard();
    }
    onClose();
  };

  const state = ride?.state;
  const over = !state || discarded || state.phase === "finished";

  return (
    <section>
      <p style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button type="button" onClick={close}>
          Back to Library
        </button>
        <b style={{ fontSize: 18 }}>Ride: {workout.name}</b>
      </p>

      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ flex: "0 0 300px" }}>
          <Group title="Rider">
            {!ride ? (
              <button type="button" onClick={start}>
                Start Ride
              </button>
            ) : (
              <>
                <button type="button" disabled={over} onClick={() => act("Paused", ride.pause())}>
                  Pause
                </button>
                <button type="button" disabled={over} onClick={() => act("Resumed", ride.resume())}>
                  Resume
                </button>
                <button type="button" disabled={over} onClick={() => act("Intensity lowered", ride.adjust(-1))}>
                  -1%
                </button>
                <button type="button" disabled={over} onClick={() => act("Intensity raised", ride.adjust(1))}>
                  +1%
                </button>
                <button type="button" disabled={over} onClick={() => act("Step skipped", ride.skip())}>
                  Skip Step
                </button>
                <button type="button" disabled={over} onClick={() => act("Lap added", ride.lap())}>
                  Lap
                </button>
                <button type="button" disabled={over} onClick={() => act("Ride finished and kept", ride.finish())}>
                  Finish
                </button>
                <button type="button" disabled={discarded} onClick={discard} style={{ color: "#c0392b" }}>
                  Discard…
                </button>
              </>
            )}
          </Group>

          <Group title="Simulated time">
            {SPEEDS.map((s) => (
              <label key={s} style={{ marginRight: 6 }}>
                <input type="radio" name="speed" checked={speed === s} onChange={() => setSpeed(s)} />{" "}
                {s === 0 ? "Stopped" : `${s}x`}
              </label>
            ))}
            <button type="button" onClick={() => run(60)} disabled={discarded}>
              +1 min
            </button>
          </Group>

          <Group title="Simulated Rider and devices">
            <button type="button" onClick={() => device(sim.turbo.pedalling ? "Rider stopped pedalling" : "Rider is pedalling", () => sim.turbo.setPedalling(!sim.turbo.pedalling))}>
              {sim.turbo.pedalling ? "Stop pedalling" : "Start pedalling"}
            </button>
            <label>
              <input
                type="checkbox"
                onChange={(e) => sim.turbo.setNoise(e.target.checked ? 0.08 : 0)}
              />{" "}
              Noisy power
            </label>
            <br />
            {sim.turbo.connected ? (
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
            <p role={message.bad ? "alert" : "status"} style={{ color: message.bad ? "#c0392b" : "#374151" }}>
              {message.text}
            </p>
          ) : null}
        </div>

        <div style={{ flex: "1 1 700px" }}>
          {state ? <RideStatus ride={ride!} state={state} discarded={discarded} /> : <p>Press Start Ride to pair the simulated Turbo and begin.</p>}
          {state && state.plan.percent ? (
            <WorkoutGraph
              plan={state.plan}
              percent={state.plan.percent}
              ftp={state.ftp}
              ride={{ samples: state.samples, playhead: state.workoutSeconds + state.cooldownSeconds }}
            />
          ) : null}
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
    <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "2px 12px", margin: "0 0 10px" }}>
      <dt>State</dt>
      <dd style={{ margin: 0, fontWeight: 600 }}>{discarded ? "Discarded" : status(state)}</dd>
      <dt>Workout clock</dt>
      <dd style={{ margin: 0 }}>
        {formatClock(state.workoutSeconds)} / {formatClock(total)}
        {state.cooldownSeconds > 0 ? ` + ${formatClock(state.cooldownSeconds)} cool-down` : ""}
      </dd>
      <dt>Current Step</dt>
      <dd style={{ margin: 0 }}>{inWorkout ? `${stepName(step)}, ${formatClock(remaining)} left` : "Cool-down"}</dd>
      <dt>Turbo target</dt>
      <dd style={{ margin: 0 }}>{ride.target} W</dd>
      <dt>Intensity</dt>
      <dd style={{ margin: 0 }}>{adjustment}</dd>
      <dt>Last second</dt>
      <dd style={{ margin: 0 }}>
        {last ? `${last.power} W, ${last.heartRate === null ? "-" : `${last.heartRate} bpm`}, ${last.cadence ?? "-"} rpm` : "-"}
      </dd>
      <dt>Devices</dt>
      <dd style={{ margin: 0 }}>
        Turbo {state.turbo}, heart-rate strap {state.heartRate}
      </dd>
      <dt>Laps</dt>
      <dd style={{ margin: 0 }}>
        {state.laps.length} ({state.laps.filter((l) => l.skipped).length} skipped)
      </dd>
    </dl>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset style={{ border: "1px solid #e2e4e8", borderRadius: 4, marginBottom: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
      <legend style={{ fontSize: 12, color: "#6b7280" }}>{title}</legend>
      {children}
    </fieldset>
  );
}
