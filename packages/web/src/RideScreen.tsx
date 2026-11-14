// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
// biome-ignore-all lint/a11y/useSemanticElements: ARIA roles chosen deliberately for custom controls; separate accessibility review
// biome-ignore-all lint/a11y/useAriaPropsSupportedByRole: existing ARIA usage; separate accessibility review
import {
  type ActionResult,
  type AppleMusicAccount,
  addSuggestedPlaylists,
  connectedMusicService,
  connectOnly,
  type Devices,
  focusWarning,
  type Gap,
  liveStats,
  MAX_INTENSITY_ADJUSTMENT,
  MUSIC_SERVICE_LABELS,
  type MusicService,
  type MusicSetup,
  type MusicSourceStore,
  type PlannedStep,
  prepareAppleMusic,
  prepareMusic,
  Ride,
  type RideFileStore,
  type RideOptions,
  type RideState,
  type SpotifyAccount,
  simulatedHeartRateStrap,
  simulatedTurbo,
  type Turbo,
  targetPower,
  ZONES,
  zoneOf,
} from "@turbo/core";
import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { askConfirm, useBack, useBrowserBack } from "./confirm.js";
import {
  arcFraction,
  onZoneColour,
  RING_SWEEP_DEGREES,
  targetAngle,
} from "./dial.js";
import { formatClock, formatDuration } from "./format.js";
import "./ride.css";
import { browserAppleMusicPlayer } from "./appleMusicLink.js";
import { Button, Chip } from "./components.js";
import { Icon } from "./icons.js";
import { LapTable } from "./LapTable.js";
import { PreRide, Simulator, type Speed } from "./PreRide.js";
import type { PreRideMusicStatus } from "./PreRideMusic.js";
import { RideMusicControls } from "./RideMusicControls.js";
import { adoptConnectedTurbo, recoveredStatus } from "./recoveredRide.js";
import { useScreenWakeLock, useTabInFront } from "./rideTiming.js";
import { useScrollToTop } from "./scrollToTop.js";
import { loadGenre, saveGenre } from "./spotifyLink.js";
import { browserSpotifyPlayer } from "./spotifyPlayer.js";
import { stepName, WorkoutGraph } from "./WorkoutGraph.js";

export type Simulation = ReturnType<typeof createSimulation>;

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
    skip: (ms: number) => void (base += ms),
    heartRate: 90,
    heartRateAt: now(),
  };
}

export function rideSubtitle(state: RideState): string {
  const type = state.plan.steps.length > 1 ? "Intervals" : "Steady";
  return `${type} · ${formatDuration(state.plan.durationSeconds)} · FTP ${state.ftp} W`;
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
          ? recoveredStatus(state).text
          : "Paused";
    case "cooldown":
      return "Cool-down: the Workout is over, keep spinning and press Finish when done";
    case "finished":
      return "Finished";
  }
}

export interface RideScreenProps {
  readonly source:
    | {
        readonly kind: "new";
        readonly name: string;
        readonly text: string;
        readonly simulated?: boolean;
      }
    | {
        readonly kind: "recovered";
        readonly ride: Ride;
        readonly sim: Simulation;
      };
  readonly ftp: number | null;
  readonly riderWeight: number;
  readonly rideFiles: RideFileStore;
  readonly devices: Devices;
  readonly onOpenDevices: () => void;
  readonly spotify?: SpotifyAccount;
  readonly musicSources?: MusicSourceStore;
  readonly appleMusic?: AppleMusicAccount;
  readonly appleMusicSources?: MusicSourceStore;
  readonly onOpenSettings?: () => void;
  readonly onClose: () => void;
}

export function RideScreen({
  source,
  ftp,
  riderWeight,
  rideFiles,
  devices,
  onOpenDevices,
  spotify,
  musicSources,
  appleMusic,
  appleMusicSources,
  onOpenSettings,
  onClose,
}: RideScreenProps) {
  const sim = useRef(
    source.kind === "recovered" ? source.sim : createSimulation(),
  ).current;
  const [ride, setRide] = useState<Ride | null>(
    source.kind === "recovered" ? source.ride : null,
  );
  const realTurbo = devices.turbo;
  const turbo: Turbo = realTurbo ?? sim.turbo;
  const realStrap = devices.strap;
  const powerMeter = devices.meter;
  const [useSimulated, setUseSimulated] = useState(
    source.kind === "new" && source.simulated === true,
  );
  const [discarded, setDiscarded] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(
    null,
  );
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => devices.subscribe(refresh), [devices]);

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
    setMessage(
      result.ok
        ? { text: label, bad: false }
        : { text: result.message, bad: true },
    );
    refresh();
  };

  const device = (label: string, change: () => void) => {
    change();
    setMessage({ text: label, bad: false });
    refresh();
  };

  const [genre, setGenre] = useState(loadGenre);
  const [setup, setSetup] = useState<{
    busy: boolean;
    problem: {
      message: string;
      reconnect: boolean;
      service: MusicService;
    } | null;
    addError: string | null;
  }>({ busy: false, problem: null, addError: null });

  const service = connectedMusicService({ spotify, appleMusic });
  const musicStatus = (): PreRideMusicStatus | null => {
    if (!spotify && !appleMusic) return null;
    if (!service) return "not-connected";
    if (
      service === "spotify" &&
      musicSources &&
      Object.keys(musicSources.load()).length === 0
    )
      return "needs-sources";
    return "ready";
  };
  const status = musicStatus();

  const addPlaylists = async () => {
    if (!spotify || !musicSources) return;
    setSetup({ busy: true, problem: null, addError: null });
    let result = await addSuggestedPlaylists(spotify, musicSources);
    if (!result.ok && result.reconnect) {
      const signedIn = await spotify.connect();
      if (signedIn.ok)
        result = await addSuggestedPlaylists(spotify, musicSources);
      else result = { ...result, message: signedIn.message };
    }
    setSetup({
      busy: false,
      problem: null,
      addError: result.ok ? null : result.message,
    });
  };

  const reconnect = async () => {
    const which = setup.problem?.service ?? service;
    const account = which === "apple-music" ? appleMusic : spotify;
    if (!which || !account) return;
    setSetup({ busy: true, problem: null, addError: null });
    const result = await connectOnly(
      () => account.connect(),
      [which === "apple-music" ? spotify : appleMusic],
    );
    setSetup({
      busy: false,
      problem: result.ok
        ? null
        : { message: result.message, reconnect: true, service: which },
      addError: null,
    });
  };

  const prepare = (): Promise<MusicSetup> | null => {
    if (genre === "off") return null;
    const wait = (ms: number) =>
      new Promise<void>((r) => window.setTimeout(r, ms));
    if (service === "apple-music" && appleMusic && appleMusicSources)
      return prepareAppleMusic({
        account: appleMusic,
        sources: appleMusicSources,
        genre,
        player: browserAppleMusicPlayer(),
        wait,
        online: navigator.onLine,
      });
    if (service === "spotify" && spotify && musicSources)
      return prepareMusic({
        account: spotify,
        sources: musicSources,
        genre,
        player: browserSpotifyPlayer(),
        wait,
        online: navigator.onLine,
      });
    return null;
  };

  const start = async (withMusic = true) => {
    if (source.kind !== "new") return;
    let music: RideOptions["music"];
    const preparing = withMusic && status === "ready" ? prepare() : null;
    if (preparing && service) {
      setSetup({ busy: true, problem: null, addError: null });
      const prepared = await preparing;
      if (prepared.kind === "problem") {
        setSetup({
          busy: false,
          problem: {
            message: prepared.message,
            reconnect: prepared.reconnect,
            service,
          },
          addError: null,
        });
        return;
      }
      setSetup({ busy: false, problem: null, addError: null });
      if (prepared.kind === "ready")
        music = {
          provider: prepared.provider,
          genre,
          service,
          sources: prepared.sources,
        };
    }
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
      ...(music ? { music } : {}),
    });
    if (result.ok) {
      setRide(result.ride);
      setMessage({
        text: "Ride started. It is Paused until you start pedalling.",
        bad: false,
      });
    } else {
      setMessage({ text: result.message, bad: true });
    }
  };

  const discard = async () => {
    if (
      !ride ||
      !(await askConfirm(
        "Discard this Ride? Its Ride File will be deleted and cannot be recovered.",
      ))
    )
      return;
    ride.discard();
    setDiscarded(true);
    setMessage({ text: "Ride discarded.", bad: false });
  };

  const close = async () => {
    const inProgress = ride && !discarded && ride.state.phase !== "finished";
    if (inProgress) {
      if (!(await askConfirm("Leave and discard the Ride in progress?")))
        return;
      ride.discard();
    }
    onClose();
  };

  useBack(() => void close());
  useBrowserBack(() => void close());
  if (ride && !discarded && source.kind === "recovered")
    adoptConnectedTurbo(ride, devices);
  const state = ride?.state;
  const over = !state || discarded || state.phase === "finished";
  const phase = !state || discarded ? null : state.phase;
  useScrollToTop(ride ? "ride" : "pre-ride");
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
        useSimulated={useSimulated}
        deviceState={devices.state}
        adapterUnavailable={devices.adapterUnavailable()}
        speed={speed}
        message={message}
        onBack={() => void close()}
        onOpenDevices={onOpenDevices}
        onUseSimulated={() => setUseSimulated(true)}
        onStart={() => void start()}
        music={
          status
            ? {
                status,
                genre,
                onGenre: (g) => {
                  setGenre(g);
                  saveGenre(g);
                  setSetup((m) => ({ ...m, problem: null }));
                },
                service:
                  MUSIC_SERVICE_LABELS[
                    setup.problem?.service ?? service ?? "spotify"
                  ],
                problem: setup.problem,
                busy: setup.busy,
                addError: setup.addError,
                onOpenSettings: () => onOpenSettings?.(),
                onAddPlaylists: () => void addPlaylists(),
                onReconnect: () => void reconnect(),
                onRideWithoutMusic: () => void start(false),
              }
            : undefined
        }
        onSpeed={changeSpeed}
        onSkip={run}
        onDevice={device}
      />
    );
  }

  return (
    <section className="ride-screen">
      <header className="ride-header">
        <Button className="ride-back" onClick={() => void close()}>
          <Icon name="back" />
          Back to library
        </Button>
        <div className="ride-header__text">
          <h2 className="ride-title-name">
            {state?.name ?? (source.kind === "new" ? source.name : "")}
          </h2>
          {state ? (
            <p className="ride-subtitle">{rideSubtitle(state)}</p>
          ) : null}
        </div>
        <Chip className="ride-header__chip">Ride session</Chip>
      </header>

      {background || wakeLockProblem ? (
        <p role="status" className="ride-notice">
          {[background, wakeLockProblem].filter(Boolean).join(" ")}
        </p>
      ) : null}

      {ride ? (
        <div className="ride-actions" role="group" aria-label="Ride controls">
          <Button disabled={over} onClick={() => act("Paused", ride.pause())}>
            <Icon name="pause" />
            Pause
          </Button>
          <Button disabled={over} onClick={() => act("Resumed", ride.resume())}>
            <Icon name="play" />
            Resume
          </Button>
          <div className="ride-intensity" role="group" aria-label="Intensity">
            <Button
              disabled={
                over || ride.state.adjustment <= -MAX_INTENSITY_ADJUSTMENT
              }
              onClick={() => act("Intensity lowered", ride.adjust(-1))}
            >
              <Icon name="minus" />
              -1%
            </Button>
            <output aria-label="Intensity as percent of plan">
              <span className="ride-pill-label">Intensity</span>
              <b>{100 + ride.state.adjustment}%</b>
            </output>
            <Button
              disabled={
                over || ride.state.adjustment >= MAX_INTENSITY_ADJUSTMENT
              }
              onClick={() => act("Intensity raised", ride.adjust(1))}
            >
              <Icon name="plus" />
              +1%
            </Button>
          </div>
          <Button
            disabled={over}
            onClick={() => act("Step skipped", ride.skip())}
          >
            <Icon name="skip" />
            Skip Step
          </Button>
          <Button disabled={over} onClick={() => act("Lap added", ride.lap())}>
            <Icon name="lap" />
            Lap
          </Button>
          <Button
            disabled={over}
            onClick={() => act("Ride finished and kept", ride.finish())}
          >
            <Icon name="finish" />
            Finish
          </Button>
          <Button
            variant="danger"
            disabled={discarded}
            onClick={() => void discard()}
          >
            <Icon name="trash" />
            Discard…
          </Button>
          {!over && state!.turbo === "dropped" && turbo.connected ? (
            <Button
              onClick={() =>
                act(
                  "Turbo paired. It holds the low default until you Resume.",
                  ride.pairTurbo(turbo),
                )
              }
            >
              Pair Turbo
            </Button>
          ) : null}
          {!over && state!.heartRate === "dropped" && sim.strap.connected ? (
            <Button
              onClick={() =>
                act(
                  "Heart-rate strap paired",
                  ride.pairHeartRateStrap(sim.strap),
                )
              }
            >
              Pair heart-rate strap
            </Button>
          ) : null}
        </div>
      ) : null}

      {ride && ride.musicState.status === "on" ? (
        <RideMusicControls
          volume={ride.musicLevel.volume}
          muted={ride.musicLevel.muted}
          disabled={over}
          onVolume={(v) => {
            ride.setMusicVolume(v);
            refresh();
          }}
          onMuted={(m) => {
            ride.setMusicMuted(m);
            refresh();
          }}
          onNextSong={() => act("Next song", ride.nextSong())}
        />
      ) : null}

      {ride?.musicState.status === "silent" ? (
        <p role="status" className="ride-message ride-music-notice">
          Music stopped: {musicStopReason(ride.musicState)} The Ride carries on.
        </p>
      ) : null}

      {message ? (
        <p
          role={message.bad ? "alert" : "status"}
          className={message.bad ? "ride-message-bad" : "ride-message"}
        >
          {message.text}
        </p>
      ) : null}

      <div className="ride-grid">
        <div className="ride-main">
          {state ? (
            <RideStatus
              state={state}
              discarded={discarded}
              onOpenDevices={onOpenDevices}
            />
          ) : (
            <p>Press Start Ride to pair the simulated Turbo and begin.</p>
          )}
          {state ? <LapTable state={state} /> : null}
          {realTurbo ? null : (
            <Simulator
              sim={sim}
              speed={speed}
              turboSimulated
              onSpeed={changeSpeed}
              onSkip={run}
              onDevice={device}
              overlay
            />
          )}
        </div>
      </div>
    </section>
  );
}

function RideStatus({
  state,
  discarded,
  onOpenDevices,
}: {
  state: RideState;
  discarded: boolean;
  onOpenDevices: () => void;
}) {
  const total = state.plan.durationSeconds;
  const inWorkout = state.workoutSeconds < total && state.phase !== "finished";
  const step =
    state.plan.steps[
      state.plan.stepAt[Math.min(state.workoutSeconds, total - 1)]!
    ]!;
  const remaining =
    step.startSeconds + step.durationSeconds - state.workoutSeconds;
  const last = state.samples[state.samples.length - 1];
  const lastGap = state.pauses[state.pauses.length - 1];
  const showPhase =
    state.phase === "paused" ||
    state.phase === "waiting" ||
    state.phase === "finished";
  const showOpenDevices =
    !discarded &&
    state.phase === "paused" &&
    state.pauseReason === "crash-recovery" &&
    recoveredStatus(state).needsDevices;

  return (
    <>
      <Readouts state={state} last={last} />
      <ProfileCard
        state={state}
        step={inWorkout ? step : null}
        remaining={remaining}
      />
      <p className="ride-status" role="status">
        {discarded ? (
          <b>Discarded</b>
        ) : showPhase ? (
          <b>{status(state)}</b>
        ) : null}
        {showOpenDevices ? (
          <button type="button" onClick={onOpenDevices}>
            Open Devices
          </button>
        ) : null}
        {lastGap ? (
          <span>
            Gaps: {state.pauses.length} ({describeGap(lastGap)})
          </span>
        ) : null}
        {state.turbo === "dropped" ? (
          <b className="ride-status-bad">Turbo dropped</b>
        ) : null}
        {state.heartRate === "dropped" ? (
          <b className="ride-status-bad">Heart-rate strap dropped</b>
        ) : null}
      </p>
    </>
  );
}

const PLACEHOLDER = "–";

function Pill({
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

function ProfileCard({
  state,
  step,
  remaining,
}: {
  state: RideState;
  step: PlannedStep | null;
  remaining: number;
}) {
  const live = liveStats(state);
  return (
    <section
      className="ride-card ride-profile"
      aria-label="Lap and Workout profile"
    >
      <p className="ride-lap">
        <span className="ride-pill-label">Current Lap</span>
        <b>
          {step
            ? `${stepName(step)}, ${formatClock(remaining)} left`
            : "Cool-down"}
        </b>
      </p>
      {state.plan.percent ? (
        <WorkoutGraph
          plan={state.plan}
          percent={state.plan.percent}
          ftp={state.ftp}
          ride={{
            samples: state.samples,
            playhead: state.workoutSeconds + state.cooldownSeconds,
          }}
        />
      ) : null}
      <div className="ride-times">
        <Pill
          label="Elapsed"
          value={formatClock(live.elapsedSeconds)}
          unit=""
        />
        <Pill
          label="To go"
          value={formatClock(live.remainingSeconds)}
          unit=""
        />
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

function Readouts({
  state,
  last,
}: {
  state: RideState;
  last: RideState["samples"][number] | undefined;
}) {
  const live = liveStats(state);
  const power = last?.power ?? null;
  const percent = power === null ? 0 : (power / state.ftp) * 100;
  const zone = ZONES[zoneOf(percent)]!;
  const number = (v: number | null | undefined, digits = 0) =>
    v === null || v === undefined ? PLACEHOLDER : v.toFixed(digits);
  const pill = (label: string, value: string, unit: string) => (
    <Pill key={label} label={label} value={value} unit={unit} />
  );
  const speedKmh = last?.speed == null ? null : last.speed * 3.6;
  const filled = arcFraction(power, state.ftp) * RING_SWEEP * RING_LENGTH;
  const inWorkout =
    state.workoutSeconds < state.plan.durationSeconds &&
    state.phase !== "finished";
  const targetWatts =
    inWorkout && state.plan.watts
      ? targetPower({ ...state, phase: "riding" })
      : null;
  const angle = targetAngle(targetWatts, state.ftp);
  const arc = (length: number) => `${length} ${RING_LENGTH}`;
  return (
    <div aria-label="Ride readouts" className="ride-readouts">
      <div
        className={
          state.phase === "finished"
            ? "ride-dial ride-dial-finished"
            : "ride-dial"
        }
      >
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
              stroke={zone.colour}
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
        <div className="ride-dial-text">
          <b aria-label="Power">{number(power)}</b>
          <span className="ride-dial-unit">{power === null ? "" : "W"}</span>
          {targetWatts === null ? null : (
            <span className="ride-dial-target">Target {targetWatts} W</span>
          )}
          {power === null ? null : (
            <ZonePill id={zone.id} name={zone.name} colour={zone.colour} />
          )}
        </div>
      </div>
      <div className="ride-pills">
        {pill("Heart rate", number(last?.heartRate), "bpm")}
        {pill("Cadence", number(last?.cadence), "rpm")}
        {pill("Speed", number(speedKmh, 1), "km/h")}
        {pill(
          "Distance",
          state.distance > 0 || last?.distance != null
            ? (state.distance / 1000).toFixed(2)
            : PLACEHOLDER,
          "km",
        )}
      </div>
      <div className="ride-pills">
        {pill("Average power", number(live.averagePower), "W")}
        {pill(
          "Work",
          live.averagePower === null ? PLACEHOLDER : number(live.workKj),
          "kJ",
        )}
        {pill(
          "Load",
          live.load === null ? PLACEHOLDER : live.load.toFixed(0),
          live.plannedLoad === null
            ? ""
            : `of ${Math.round(live.plannedLoad)} planned`,
        )}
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
  const crash =
    gap.recoveredAt === undefined
      ? ""
      : `, ${seconds(gap.recoveredAt)} until recovery`;
  return `${GAP_REASONS[gap.reason]} at ${formatClock(gap.workoutSecond)}: ${length}${crash}`;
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

const STOP_REASONS = {
  "not-premium": "Music needs Spotify Premium.",
  "signed-out": "Spotify sign-in expired.",
  offline: "Spotify could not be reached.",
  unavailable: "Spotify could not be reached.",
  failed: "The player could not start.",
} as const;

function musicStopReason(state: {
  reason: keyof typeof STOP_REASONS;
  message?: string;
}): string {
  return state.message ?? STOP_REASONS[state.reason];
}
