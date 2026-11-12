// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
/**
 * A Ride is a fold over its Ride File: an append-only JSONL log of events
 * (ADR 0001). Every Rider action and device event is decided against the
 * current state, appended to the file as one line, and only then applied, so
 * folding the file always reproduces the Ride exactly.
 *
 * Lifecycle: a Ride starts Paused ("waiting") with the Turbo at a low default;
 * the Workout clock starts when the Rider pedals above a small threshold; each
 * second while riding the Step's target (scaled by the Intensity Adjustment) is
 * sent to the Turbo and a sample is recorded; Pause stops recording and drops to
 * the low default; Resume is manual; after the last Step the Ride records in
 * cool-down at the low default until Finish.
 *
 * Crash Resume: re-folding a surviving Ride File and appending a
 * crash-recovery line gives a Paused Ride whose devices must be re-paired
 * (Bluetooth connections do not survive a crash) before the Rider can Resume.
 */
import type { Device, Reading, Turbo } from "./device.js";
import type { MusicProblem, MusicProvider } from "./music.js";
import {
  buildSoundtrack,
  type EnergyTier,
  type MusicSources,
  type SoundtrackEntry,
  type TierSegment,
  tierAt,
  tierSegments,
} from "./soundtrack.js";
import {
  DEFAULT_RIDER_WEIGHT,
  type SpeedModel,
  speedModel,
  virtualSpeed,
} from "./virtualSpeed.js";
import {
  type Plan,
  parseWorkout,
  planWorkout,
  type WorkoutStep,
} from "./workout.js";

/** The resistance the Turbo holds whenever the Workout is not being ridden. */
export const LOW_DEFAULT_WATTS = 50;
/** Power above which the Rider counts as pedalling. */
export const PEDAL_THRESHOLD_WATTS = 20;
/** The Intensity Adjustment limit, in percent either way. */
export const MAX_INTENSITY_ADJUSTMENT = 25;
/** One sample per second of Workout time. */
const SAMPLE_MS = 1000;
const round = (value: number, places: number) =>
  Math.round(value * 10 ** places) / 10 ** places;

export type PauseReason = "rider" | "turbo-disconnected" | "crash-recovery";

/** One line of the Ride File. Timestamps are milliseconds since the epoch. */
export type RideEvent =
  | {
      readonly type: "ride-start";
      readonly ts: number;
      readonly name: string;
      /** The Workout notation as ridden. */
      readonly text: string;
      readonly ftp: number;
      /** The Workout's Steps with every target resolved to watts. */
      readonly steps: readonly WorkoutStep[];
      readonly heartRateStrap: boolean;
      /** True when a separate power meter was chosen to override the Turbo's power. */
      readonly powerMeter?: boolean;
      /** The Virtual Speed parameters in effect; absent in Ride Files from before Virtual Speed. */
      readonly speedModel?: SpeedModel;
    }
  | {
      /** The Soundtrack planned when the Ride started; absent without music. */
      readonly type: "soundtrack-plan";
      readonly ts: number;
      readonly genre: string;
      readonly entries: readonly SoundtrackEntry[];
    }
  | {
      /** Music was planned but is not playing, from this Workout second. */
      readonly type: "music-stopped";
      readonly ts: number;
      readonly workoutSecond: number;
      readonly reason: MusicStopReason;
      readonly message?: string;
    }
  | {
      /** A track began playing, at this Workout second. */
      readonly type: "track-start";
      readonly ts: number;
      readonly trackId: string;
      readonly tier: EnergyTier;
      readonly workoutSecond: number;
    }
  | {
      readonly type: "track-end";
      readonly ts: number;
      readonly trackId: string;
      readonly reason: TrackEnd;
    }
  | { readonly type: "pedal"; readonly ts: number }
  | {
      readonly type: "sample";
      readonly ts: number;
      readonly power: number;
      readonly heartRate: number | null;
      readonly cadence: number | null;
      readonly target: number;
      readonly adjustment: number;
      /** Virtual Speed in m/s and running distance in metres; absent in older Ride Files. */
      readonly speed?: number;
      readonly distance?: number;
    }
  | {
      readonly type: "pause";
      readonly ts: number;
      readonly reason: PauseReason;
    }
  | { readonly type: "resume"; readonly ts: number }
  | { readonly type: "adjust"; readonly ts: number; readonly delta: number }
  | { readonly type: "skip"; readonly ts: number }
  | { readonly type: "lap"; readonly ts: number }
  | { readonly type: "turbo-drop"; readonly ts: number }
  | { readonly type: "turbo-return"; readonly ts: number }
  | { readonly type: "heart-rate-drop"; readonly ts: number }
  | { readonly type: "heart-rate-return"; readonly ts: number }
  | { readonly type: "finish"; readonly ts: number }
  | { readonly type: "crash-recovery"; readonly ts: number };

/** Why planned music is not playing: a provider problem, or a failure mid-Ride. */
export type MusicStopReason = MusicProblem | "unavailable" | "failed";

/** What a screen can tell the Rider about the music. */
export type MusicState =
  | { readonly status: "off" }
  | { readonly status: "on" }
  | {
      readonly status: "silent";
      readonly reason: MusicStopReason;
      readonly message?: string;
      /** The Workout second the music stopped, or was found unable to start. */
      readonly workoutSecond: number;
    };

/** How a played track ended: on its own, cut at a tier boundary, or otherwise. */
export type TrackEnd =
  | "ended"
  | "cut"
  | "workout-over"
  | "ride-over"
  | "failed"
  /** Cut by skipping a Step into another Energy Tier. */
  | "skip"
  /** Replaced because the Rider asked for the next song. */
  | "next-song"
  /** The app crashed while it played. */
  | "crash";

export type RidePhase =
  | "waiting"
  | "riding"
  | "paused"
  | "cooldown"
  | "finished";

export interface RideSample {
  readonly ts: number;
  /** Workout time of the sample; cool-down continues past the Workout's end. */
  readonly workoutSecond: number;
  readonly power: number;
  readonly heartRate: number | null;
  readonly cadence: number | null;
  readonly target: number;
  readonly adjustment: number;
  /** Virtual Speed in metres per second, or null in a Ride File from before Virtual Speed. */
  readonly speed: number | null;
  /** Running distance in metres at the end of the sample, or null as above. */
  readonly distance: number | null;
}

export interface Lap {
  readonly kind: "step" | "manual" | "cooldown";
  /** The Step the Lap belongs to, or null in cool-down. */
  readonly stepIndex: number | null;
  readonly startSecond: number;
  /** null while the Lap is open. */
  readonly endSecond: number | null;
  /** Index of the Lap's first sample and how many samples it holds. */
  readonly firstSample: number;
  readonly sampleCount: number;
  readonly skipped: boolean;
}

export interface Gap {
  readonly from: number;
  /** null while still Paused. */
  readonly to: number | null;
  readonly reason: PauseReason;
  readonly workoutSecond: number;
  /** For a crash gap, when the Ride was recovered; the crash lies between `from` and this. */
  readonly recoveredAt?: number;
}

export type ConnectionState = "connected" | "dropped" | "none";

export interface RideState {
  readonly name: string;
  readonly text: string;
  readonly ftp: number;
  /** The Virtual Speed parameters recorded with the Ride, or null in an older Ride File. */
  readonly speedModel: SpeedModel | null;
  /** Distance ridden so far in metres. */
  readonly distance: number;
  readonly plan: Plan;
  readonly phase: RidePhase;
  readonly pauseReason: PauseReason | null;
  /** Seconds of Workout time reached. */
  readonly workoutSeconds: number;
  readonly cooldownSeconds: number;
  readonly pedalled: boolean;
  readonly adjustment: number;
  readonly turbo: ConnectionState;
  readonly heartRate: ConnectionState;
  readonly samples: readonly RideSample[];
  readonly laps: readonly Lap[];
  readonly pauses: readonly Gap[];
  readonly lastTs: number;
  /**
   * When the next one-second sample falls due, or null when not recording. The
   * Workout clock is derived from this timestamp, never from counting ticks.
   */
  readonly nextSampleAt: number | null;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type State = Mutable<Omit<RideState, "samples" | "laps" | "pauses">> & {
  samples: RideSample[];
  laps: Mutable<Lap>[];
  pauses: Mutable<Gap>[];
};

function openLap(s: State, kind: Lap["kind"], stepIndex: number | null): void {
  s.laps.push({
    kind,
    stepIndex,
    startSecond: s.workoutSeconds + s.cooldownSeconds,
    endSecond: null,
    firstSample: s.samples.length,
    sampleCount: 0,
    skipped: false,
  });
}

function closeLap(s: State, skipped = false): void {
  const lap = s.laps[s.laps.length - 1];
  if (!lap || lap.endSecond !== null) return;
  lap.endSecond = s.workoutSeconds + s.cooldownSeconds;
  if (skipped) lap.skipped = true;
}

function enterCooldown(s: State): void {
  closeLap(s);
  s.workoutSeconds = s.plan.durationSeconds;
  openLap(s, "cooldown", null);
  s.phase = "cooldown";
}

const currentStep = (s: RideState) =>
  s.plan.stepAt[Math.min(s.workoutSeconds, s.plan.durationSeconds - 1)]!;

function begin(event: Extract<RideEvent, { type: "ride-start" }>): State {
  const s: State = {
    name: event.name,
    text: event.text,
    ftp: event.ftp,
    speedModel: event.speedModel ?? null,
    distance: 0,
    plan: planWorkout({ steps: event.steps }, event.ftp),
    phase: "waiting",
    pauseReason: null,
    workoutSeconds: 0,
    cooldownSeconds: 0,
    pedalled: false,
    adjustment: 0,
    turbo: "connected",
    heartRate: event.heartRateStrap ? "connected" : "none",
    samples: [],
    laps: [],
    pauses: [],
    lastTs: event.ts,
    nextSampleAt: null,
  };
  openLap(s, "step", 0);
  return s;
}

/** Applies one event to the state in place. */
function apply(s: State, event: RideEvent): void {
  switch (event.type) {
    case "ride-start":
      throw new Error("A Ride File has only one ride-start, on its first line");
    case "soundtrack-plan":
    case "track-start":
    case "track-end":
    case "music-stopped":
      break;
    case "pedal":
      s.phase = "riding";
      s.pedalled = true;
      s.nextSampleAt = event.ts + SAMPLE_MS;
      break;
    case "sample": {
      if (s.phase !== "riding" && s.phase !== "cooldown") break;
      const lap = () => s.laps[s.laps.length - 1]!;
      if (s.phase === "riding") {
        const step = currentStep(s);
        if (lap().stepIndex !== step) {
          closeLap(s);
          openLap(s, "step", step);
        }
      }
      const { ts, power, heartRate, cadence, target, adjustment } = event;
      const speed = event.speed ?? null;
      const distance = event.distance ?? null;
      if (distance !== null) s.distance = distance;
      s.samples.push({
        ts,
        workoutSecond: s.workoutSeconds + s.cooldownSeconds,
        power,
        heartRate,
        cadence,
        target,
        adjustment,
        speed,
        distance,
      });
      lap().sampleCount++;
      if (s.phase === "cooldown") s.cooldownSeconds++;
      else if (++s.workoutSeconds >= s.plan.durationSeconds) enterCooldown(s);
      s.nextSampleAt = ts + SAMPLE_MS;
      break;
    }
    case "pause":
      s.phase = "paused";
      s.pauseReason = event.reason;
      s.nextSampleAt = null;
      s.pauses.push({
        from: event.ts,
        to: null,
        reason: event.reason,
        workoutSecond: s.workoutSeconds + s.cooldownSeconds,
      });
      break;
    case "resume": {
      const gap = s.pauses[s.pauses.length - 1];
      if (gap && gap.to === null) gap.to = event.ts;
      s.phase = !s.pedalled
        ? "waiting"
        : s.workoutSeconds >= s.plan.durationSeconds
          ? "cooldown"
          : "riding";
      s.pauseReason = null;
      s.nextSampleAt = s.phase === "waiting" ? null : event.ts + SAMPLE_MS;
      break;
    }
    case "adjust":
      s.adjustment += event.delta;
      break;
    case "skip": {
      const next = currentStep(s) + 1;
      closeLap(s, true);
      const nextStep = s.plan.steps[next];
      if (!nextStep) {
        enterCooldown(s);
      } else {
        s.workoutSeconds = nextStep.startSeconds;
        openLap(s, "step", next);
      }
      break;
    }
    case "lap":
      closeLap(s);
      openLap(s, "manual", currentStep(s));
      break;
    case "turbo-drop":
      s.turbo = "dropped";
      break;
    case "turbo-return":
      s.turbo = "connected";
      break;
    case "heart-rate-drop":
      s.heartRate = "dropped";
      break;
    case "heart-rate-return":
      s.heartRate = "connected";
      break;
    case "finish":
      closeLap(s);
      s.phase = "finished";
      s.nextSampleAt = null;
      break;
    case "crash-recovery": {
      // A pause open at the crash ends at the last line written before it;
      // the crash gap runs from there until the Rider Resumes.
      const open = s.pauses[s.pauses.length - 1];
      if (open && open.to === null) open.to = s.lastTs;
      s.pauses.push({
        from: s.lastTs,
        to: null,
        reason: "crash-recovery",
        workoutSecond: s.workoutSeconds + s.cooldownSeconds,
        recoveredAt: event.ts,
      });
      s.phase = "paused";
      s.pauseReason = "crash-recovery";
      s.nextSampleAt = null;
      if (s.turbo !== "none") s.turbo = "dropped";
      if (s.heartRate !== "none") s.heartRate = "dropped";
      break;
    }
  }
  s.lastTs = event.ts;
}

function foldEvents(events: readonly RideEvent[]): State {
  const [first, ...rest] = events;
  if (first?.type !== "ride-start")
    throw new Error("A Ride File starts with a ride-start line");
  const s = begin(first);
  for (const event of rest) apply(s, event);
  return s;
}

const parseLines = (lines: readonly string[]) =>
  lines.filter((l) => l.trim() !== "").map((l) => JSON.parse(l) as RideEvent);

/** Rebuilds a Ride's state from the lines of its Ride File. */
export function foldRideFile(lines: readonly string[]): RideState {
  return foldEvents(parseLines(lines));
}

/** The power the Turbo should hold now. */
export function targetPower(s: RideState): number {
  if (s.phase !== "riding") return LOW_DEFAULT_WATTS;
  const planned =
    s.plan.watts![Math.min(s.workoutSeconds, s.plan.durationSeconds - 1)]!;
  return Math.round(planned * (1 + s.adjustment / 100));
}

/** Where a Ride File's lines are kept. Appends are written through to storage as they happen. */
export interface RideFile {
  append(line: string): void;
  lines(): readonly string[];
  /** Deletes the Ride File. */
  clear(): void;
}

export function memoryRideFile(initial: readonly string[] = []): RideFile {
  let lines = [...initial];
  return {
    append: (line) => void lines.push(line),
    lines: () => lines,
    clear: () => void (lines = []),
  };
}

export interface Clock {
  /** Milliseconds since the epoch. */
  now(): number;
}

export type ActionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

export type StartResult =
  | { readonly ok: true; readonly ride: Ride }
  | { readonly ok: false; readonly message: string };

export interface RecoverOptions {
  /** The surviving Ride File, holding its lines. */
  readonly file: RideFile;
  readonly clock: Clock;
  /** Music for the resumed Ride; it stays silent until the Rider Resumes. */
  readonly music?: RideOptions["music"];
}

export interface RideOptions {
  readonly name: string;
  readonly text: string;
  readonly ftp: number | null;
  readonly turbo: Turbo;
  readonly heartRateStrap: Device | null;
  /** Optional power meter; while connected its power overrides the Turbo's. */
  readonly powerMeter?: Device | null;
  /** The Rider's weight in kilograms, for Virtual Speed. Defaults to a typical weight. */
  readonly riderWeight?: number;
  readonly clock: Clock;
  readonly file: RideFile;
  /** Music for the Ride. Absent, or with Genre Off, the Ride has no Soundtrack. */
  readonly music?: {
    readonly provider: MusicProvider;
    /** The Genre's name, or "off". */
    readonly genre: string;
    readonly sources: MusicSources;
  };
}

/** The track now playing and where it sits on the Workout clock. */
interface Playing {
  readonly trackId: string;
  readonly tier: EnergyTier;
  /** The track's full length in seconds. */
  readonly length: number;
  /** Seconds into the track at `anchorSecond`. */
  offset: number;
  anchorSecond: number;
  /** Where the track stops on the Workout clock, and whether that cuts it. */
  endSecond: number;
  cut: boolean;
  paused: boolean;
  /** Why the track is to be cut at the next sync, when it is not just ending. */
  cutBy?: TrackEnd;
}

/** The Ride's Soundtrack, rebuilt from the clock whenever a skip moves it. */
interface Music {
  readonly provider: MusicProvider;
  readonly sources: MusicSources;
  readonly segments: readonly TierSegment[];
  entries: SoundtrackEntry[];
  readonly played: Set<string>;
  playing: Playing | null;
  unsubscribe: () => void;
}

const OK: ActionResult = { ok: true };
const refuse = (message: string): ActionResult => ({ ok: false, message });

/** A Ride in progress: Rider commands and device events in, Ride File lines and Turbo commands out. */
export class Ride {
  private discarded = false;
  private lastSent: number | null = null;
  private musicVolume = 1;
  private musicMuted = false;
  private turbo: Turbo | null = null;
  private strap: Device | null = null;
  private meter: Device | null = null;
  private unsubscribeTurbo: (() => void) | null = null;
  private unsubscribeStrap: (() => void) | null = null;
  private music: Music | null = null;
  private silence: Extract<MusicState, { status: "silent" }> | null = null;

  private constructor(
    private readonly s: State,
    private readonly file: RideFile,
    private readonly clock: Clock,
  ) {}

  static start(options: RideOptions): StartResult {
    const parsed = parseWorkout(options.text);
    if (!parsed.ok)
      return {
        ok: false,
        message:
          "This Workout has errors, so it cannot be ridden. Fix it in the editor.",
      };
    if (options.ftp === null)
      return {
        ok: false,
        message:
          "Set your FTP before riding, so every target resolves to watts.",
      };
    if (!options.turbo.connected)
      return {
        ok: false,
        message:
          "The Turbo is not connected. Pair it before starting the Ride.",
      };
    const ftp = options.ftp;
    const steps = parsed.workout.steps.map((step): WorkoutStep => {
      const watts = (value: number) =>
        step.target.unit === "w" ? value : (value * ftp) / 100;
      const target =
        step.target.kind === "ramp"
          ? {
              kind: "ramp" as const,
              from: watts(step.target.from),
              to: watts(step.target.to),
              unit: "w" as const,
            }
          : {
              kind: "steady" as const,
              value: watts(step.target.value),
              unit: "w" as const,
            };
      return { ...step, target };
    });
    const event: RideEvent = {
      type: "ride-start",
      ts: options.clock.now(),
      name: options.name,
      text: options.text,
      ftp,
      steps,
      heartRateStrap: options.heartRateStrap !== null,
      powerMeter: options.powerMeter != null,
      speedModel: speedModel(options.riderWeight ?? DEFAULT_RIDER_WEIGHT),
    };
    options.file.append(JSON.stringify(event));
    const ride = new Ride(begin(event), options.file, options.clock);
    ride.connectTurbo(options.turbo);
    if (options.heartRateStrap) ride.connectStrap(options.heartRateStrap);
    ride.meter = options.powerMeter ?? null;
    if (options.music && options.music.genre !== "off")
      ride.startMusic(options.music);
    return { ok: true, ride };
  }

  /**
   * Resumes a Ride after a crash from its surviving Ride File. The Ride comes
   * back Paused with no devices; pair the Turbo (and optionally the strap)
   * before the Rider can Resume.
   */
  static recover(options: RecoverOptions): StartResult {
    let state: State;
    try {
      state = foldEvents(parseLines(options.file.lines()));
    } catch {
      return {
        ok: false,
        message:
          "This Ride File cannot be read, so the Ride cannot be Resumed.",
      };
    }
    if (state.phase === "finished")
      return { ok: false, message: "This Ride is already finished." };
    const ride = new Ride(state, options.file, options.clock);
    const played = new Set<string>();
    let open: string | null = null;
    for (const line of parseLines(options.file.lines())) {
      if (line.type === "track-start") {
        played.add(line.trackId);
        open = line.trackId;
      } else if (line.type === "track-end") open = null;
    }
    // A track still open in the file was playing when the app crashed.
    if (open !== null)
      ride.logMusic({
        type: "track-end",
        ts: ride.now(),
        trackId: open,
        reason: "crash",
      });
    ride.record({ type: "crash-recovery", ts: ride.now() });
    const music = options.music;
    if (music && music.genre !== "off") ride.startMusic(music, played);
    return { ok: true, ride };
  }

  get state(): RideState {
    return this.s;
  }

  /** Whether music is on, off, or planned but silent, and why. */
  get musicState(): MusicState {
    if (this.silence) return this.silence;
    return this.music ? { status: "on" } : { status: "off" };
  }

  /** The Rider's music volume (0 to 1) and mute, as last set. */
  get musicLevel(): { readonly volume: number; readonly muted: boolean } {
    return { volume: this.musicVolume, muted: this.musicMuted };
  }

  /** Sets the music volume (0 to 1) at once; never touches the Workout. */
  setMusicVolume(volume: number): ActionResult {
    if (!this.music) return refuse("There is no music to adjust.");
    this.musicVolume = Math.min(1, Math.max(0, volume));
    this.music.provider.setVolume(this.musicVolume);
    return OK;
  }

  /** Mutes or unmutes the music at once; never touches the Workout. */
  setMusicMuted(muted: boolean): ActionResult {
    if (!this.music) return refuse("There is no music to adjust.");
    this.musicMuted = muted;
    this.music.provider.setMuted(muted);
    return OK;
  }

  /** The power the Turbo is being asked to hold. */
  get target(): number {
    return targetPower(this.s);
  }

  /**
   * Brings the Ride up to the clock: detects pedalling, then records one
   * sample for every second of Workout time that has fallen due since the last
   * one. Ticks may come late or bunched (a throttled tab); they only delay the
   * samples, never change how many there are or where Step boundaries fall.
   */
  tick(): void {
    if (this.closed) return;
    const { turbo } = this;
    if (!turbo || this.s.turbo !== "connected") return;
    if (this.s.phase === "waiting") {
      if ((this.powerReading(turbo).power ?? 0) > PEDAL_THRESHOLD_WATTS)
        this.record({ type: "pedal", ts: this.now() });
    } else {
      this.catchUp();
    }
    this.applyTarget();
  }

  /** The Turbo's reading, with power taken from the power meter when one is connected and reporting. */
  private powerReading(turbo: Turbo): Reading {
    const reading = turbo.reading();
    const meterPower = this.meter?.connected
      ? this.meter.reading().power
      : null;
    return meterPower === null ? reading : { ...reading, power: meterPower };
  }

  /** Records every sample due by now, using the latest device readings. */
  private catchUp(): void {
    const { turbo, strap } = this;
    if (this.closed || !turbo || this.s.turbo !== "connected") return;
    const now = this.now();
    if (this.s.nextSampleAt === null || this.s.nextSampleAt > now) return;
    const reading = this.powerReading(turbo);
    const heartRate =
      strap && this.s.heartRate === "connected"
        ? strap.reading().heartRate
        : null;
    while (this.s.nextSampleAt !== null && this.s.nextSampleAt <= now) {
      const model = this.s.speedModel;
      const speed = model ? virtualSpeed(reading.power ?? 0, model) : undefined;
      this.record({
        type: "sample",
        ts: this.s.nextSampleAt,
        power: reading.power ?? 0,
        heartRate,
        cadence: reading.cadence,
        target: this.target,
        adjustment: this.s.adjustment,
        ...(speed === undefined
          ? {}
          : {
              speed: round(speed, 3),
              distance: round(this.s.distance + speed * (SAMPLE_MS / 1000), 2),
            }),
      });
    }
  }

  pause(): ActionResult {
    this.catchUp();
    const p = this.s.phase;
    if (p === "paused") return refuse("The Ride is already Paused.");
    if (p !== "riding" && p !== "cooldown")
      return refuse(this.idleMessage("pause"));
    return this.act({ type: "pause", ts: this.now(), reason: "rider" });
  }

  resume(): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    if (this.s.phase !== "paused") {
      return refuse(
        this.s.phase === "waiting"
          ? "The Ride starts when you start pedalling."
          : "The Ride is not Paused.",
      );
    }
    if (this.s.turbo !== "connected" || !this.turbo)
      return refuse("The Turbo is not connected. Re-pair it before resuming.");
    return this.act({ type: "resume", ts: this.now() });
  }

  /** Changes the Intensity Adjustment by one percent, +1 or -1. */
  adjust(delta: number): ActionResult {
    this.catchUp();
    const p = this.s.phase;
    if (this.closed || (p !== "waiting" && p !== "riding" && p !== "paused")) {
      return refuse(
        "Intensity can only be adjusted before or during the Workout.",
      );
    }
    if (delta !== 1 && delta !== -1)
      return refuse("Intensity is adjusted in 1% steps.");
    if (Math.abs(this.s.adjustment + delta) > MAX_INTENSITY_ADJUSTMENT) {
      return refuse(
        `Intensity Adjustment is limited to ${MAX_INTENSITY_ADJUSTMENT}% either way.`,
      );
    }
    return this.act({ type: "adjust", ts: this.now(), delta });
  }

  skip(): ActionResult {
    this.catchUp();
    if (this.s.phase !== "riding")
      return refuse(this.idleMessage("skip a Step"));
    return this.act({ type: "skip", ts: this.now() });
  }

  lap(): ActionResult {
    this.catchUp();
    if (this.s.phase !== "riding") return refuse(this.idleMessage("add a Lap"));
    return this.act({ type: "lap", ts: this.now() });
  }

  /** Pairs a Turbo to this Ride, replacing any earlier one, as after a crash. It is held at the low default while Paused. */
  pairTurbo(turbo: Turbo): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    if (!turbo.connected)
      return refuse("The Turbo is not connected. Try pairing it again.");
    this.connectTurbo(turbo);
    if (this.s.turbo !== "connected")
      this.record({ type: "turbo-return", ts: this.now() });
    this.applyTarget();
    return OK;
  }

  /** Pairs a heart-rate strap to this Ride, replacing any earlier one. */
  pairHeartRateStrap(strap: Device): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    if (!strap.connected)
      return refuse(
        "The heart-rate strap is not connected. Try pairing it again.",
      );
    this.connectStrap(strap);
    if (this.s.heartRate !== "connected")
      this.record({ type: "heart-rate-return", ts: this.now() });
    return OK;
  }

  /** Chooses a power meter for this Ride (or none), overriding the Turbo's power while it is connected. */
  pairPowerMeter(meter: Device | null): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    if (meter && !meter.connected)
      return refuse("The power meter is not connected. Try pairing it again.");
    this.meter = meter;
    return OK;
  }

  /** Ends the Ride and keeps it, however early. */
  finish(): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    this.catchUp();
    if (this.s.samples.length === 0)
      return refuse(
        "Nothing recorded yet, so there is no Ride to keep. Discard it instead.",
      );
    const result = this.act({ type: "finish", ts: this.now() });
    this.stopListening();
    return result;
  }

  /** Throws the Ride away, emptying its Ride File. The UI confirms first. */
  discard(): void {
    if (this.discarded) return;
    this.discarded = true;
    this.file.clear();
    this.music?.provider.pause();
    this.music?.unsubscribe();
    this.music = null;
    this.sendLowDefault();
    this.stopListening();
  }

  private get closed(): boolean {
    return this.discarded || this.s.phase === "finished";
  }

  private idleMessage(action: string): string {
    switch (this.s.phase) {
      case "waiting":
        return `Start pedalling before you ${action}.`;
      case "paused":
        return `The Ride is Paused. Resume before you ${action}.`;
      case "cooldown":
        return `The Workout is over; you can't ${action} in cool-down.`;
      default:
        return "There is no Ride in progress.";
    }
  }

  private connectTurbo(turbo: Turbo): void {
    this.unsubscribeTurbo?.();
    this.turbo = turbo;
    this.lastSent = null;
    this.unsubscribeTurbo = turbo.onConnectionChange((connected) =>
      this.onTurbo(connected),
    );
    this.applyTarget();
  }

  private connectStrap(strap: Device): void {
    this.unsubscribeStrap?.();
    this.strap = strap;
    this.unsubscribeStrap = strap.onConnectionChange((connected) =>
      this.onHeartRate(connected),
    );
  }

  private onTurbo(connected: boolean): void {
    if (this.closed) return;
    if (connected) {
      if (this.s.turbo === "dropped")
        this.record({ type: "turbo-return", ts: this.now() });
      this.lastSent = null;
      this.applyTarget();
      return;
    }
    if (this.s.turbo !== "connected") return;
    const recording = this.s.phase === "riding" || this.s.phase === "cooldown";
    this.record({ type: "turbo-drop", ts: this.now() });
    if (recording)
      this.record({
        type: "pause",
        ts: this.now(),
        reason: "turbo-disconnected",
      });
  }

  private onHeartRate(connected: boolean): void {
    if (this.closed) return;
    if (connected && this.s.heartRate === "dropped")
      this.record({ type: "heart-rate-return", ts: this.now() });
    if (!connected && this.s.heartRate === "connected")
      this.record({ type: "heart-rate-drop", ts: this.now() });
  }

  private act(event: RideEvent): ActionResult {
    if (this.discarded) return refuse("This Ride was discarded.");
    this.record(event);
    this.applyTarget();
    return OK;
  }

  /** Appends the event to the Ride File, then applies it. */
  private record(event: RideEvent): void {
    // A skip moves the clock: note how far into the track it was just before.
    const before = event.type === "skip" ? this.musicPosition() : null;
    this.file.append(JSON.stringify(event));
    apply(this.s, event);
    if (event.type === "skip") this.musicSkipped(before);
    this.syncMusic();
  }

  private startMusic(
    options: NonNullable<RideOptions["music"]>,
    played: ReadonlySet<string> = new Set(),
  ): void {
    const { plan } = this.s;
    const segments = tierSegments(plan.percent, plan.durationSeconds);
    const entries = buildSoundtrack({
      segments,
      sources: options.sources,
      exclude: played,
      fromSecond: this.s.workoutSeconds,
    });
    this.file.append(
      JSON.stringify({
        type: "soundtrack-plan",
        ts: this.now(),
        genre: options.genre,
        entries,
      } satisfies RideEvent),
    );
    const music: Music = {
      provider: options.provider,
      sources: options.sources,
      segments,
      entries,
      played: new Set(played),
      playing: null,
      unsubscribe: () => {},
    };
    if (!options.provider.connected) {
      this.stopMusic(options.provider.problem ?? "unavailable");
      return;
    }
    music.unsubscribe = options.provider.onFailure((message) =>
      this.musicFailed(message),
    );
    this.music = music;
  }

  /** Seconds into the playing track, on the Workout clock. */
  private musicPosition(): number | null {
    const playing = this.music?.playing;
    if (!playing) return null;
    return playing.offset + (this.s.workoutSeconds - playing.anchorSecond);
  }

  /**
   * After a skip: a track whose tier still holds keeps playing and the rest of
   * the Soundtrack is rebuilt around it; a changed tier changes track on the
   * next sync. Tracks already played are never used again.
   */
  private musicSkipped(position: number | null): void {
    const m = this.music;
    if (!m) return;
    const t = this.s.workoutSeconds;
    const playing = m.playing;
    const keep =
      playing && position !== null && playing.tier === this.currentTier()
        ? playing
        : null;
    if (keep) {
      keep.offset = position ?? 0;
      keep.anchorSecond = t;
    } else if (playing) {
      playing.cut = true;
      playing.cutBy = "skip";
    }
    m.entries = buildSoundtrack({
      segments: m.segments,
      sources: m.sources,
      exclude: m.played,
      fromSecond: t,
      continuing: keep
        ? {
            trackId: keep.trackId,
            tier: keep.tier,
            remainingSeconds: Math.round(keep.length - keep.offset),
          }
        : undefined,
    });
  }

  /**
   * Swaps the playing track for an unplayed one from the same tier and rebuilds
   * the rest of that tier segment. Tier boundaries never move.
   */
  nextSong(): ActionResult {
    const m = this.music;
    const playing = m?.playing;
    const none = refuse("There is no other song for this part of the Workout.");
    if (!m || !playing || this.s.phase !== "riding") return none;
    const t = this.s.workoutSeconds;
    const segment = m.segments.find(
      (seg) => seg.startSecond <= t && t < seg.endSecond,
    );
    if (!segment || segment.tier !== playing.tier) return none;
    const later = m.entries.filter((e) => e.startSecond >= segment.endSecond);
    const taken = new Set([...m.played, ...later.map((e) => e.trackId)]);
    const next = m.sources[segment.tier].find(
      (track) => !taken.has(track.id) && track.durationSeconds > 0,
    );
    if (!next) return none;
    const rest = buildSoundtrack({
      segments: [segment],
      sources: m.sources,
      exclude: new Set([...taken, next.id]),
      fromSecond: t,
      continuing: {
        trackId: next.id,
        tier: segment.tier,
        remainingSeconds: next.durationSeconds,
      },
    });
    m.entries = [...rest, ...later];
    this.stopTrack("next-song");
    const first = rest[0];
    if (first) this.startTrack(m, first);
    return OK;
  }

  private currentTier(): EnergyTier | null {
    return this.music
      ? tierAt(this.music.segments, this.s.workoutSeconds)
      : null;
  }

  /** Tells the provider what to play for the Workout clock and the phase. */
  private syncMusic(): void {
    const m = this.music;
    if (!m) return;
    const { phase, workoutSeconds: t } = this.s;
    const riding = phase === "riding";
    if (!riding && phase !== "paused" && phase !== "waiting") {
      this.stopTrack(phase === "finished" ? "ride-over" : "workout-over");
      return;
    }
    if (phase === "waiting") return;
    const playing = m.playing;
    if (phase === "paused") {
      if (playing && !playing.paused) {
        m.provider.pause();
        playing.paused = true;
      }
      return;
    }
    const entry = m.entries.find((e) => e.startSecond <= t && t < e.endSecond);
    if (playing && entry && entry.trackId === playing.trackId) {
      playing.endSecond = entry.endSecond;
      playing.cut = entry.cut;
      if (playing.paused) {
        m.provider.resume();
        playing.paused = false;
      }
      return;
    }
    if (playing) {
      const ended = playing.endSecond <= t && !playing.cut;
      this.stopTrack(ended ? "ended" : (playing.cutBy ?? "cut"), !ended);
    }
    if (entry) this.startTrack(m, entry);
  }

  private startTrack(m: Music, entry: SoundtrackEntry): void {
    const length =
      m.sources[entry.tier].find((track) => track.id === entry.trackId)
        ?.durationSeconds ?? entry.endSecond - entry.startSecond;
    m.played.add(entry.trackId);
    m.playing = {
      trackId: entry.trackId,
      tier: entry.tier,
      length,
      offset: 0,
      anchorSecond: entry.startSecond,
      endSecond: entry.endSecond,
      cut: entry.cut,
      paused: false,
    };
    this.logMusic({
      type: "track-start",
      ts: this.now(),
      trackId: entry.trackId,
      tier: entry.tier,
      workoutSecond: this.s.workoutSeconds,
    });
    m.provider.play(entry.trackId, 0);
  }

  /** Ends the playing track, fading it out when it is cut short. */
  private stopTrack(reason: TrackEnd, fade = reason !== "ended"): void {
    const m = this.music;
    const playing = m?.playing;
    if (!m || !playing) return;
    m.playing = null;
    if (fade && !playing.paused) m.provider.fadeOut();
    this.logMusic({
      type: "track-end",
      ts: this.now(),
      trackId: playing.trackId,
      reason,
    });
  }

  /** Music lines only describe what played; they never change the Ride's state. */
  private logMusic(event: RideEvent): void {
    this.file.append(JSON.stringify(event));
    apply(this.s, event);
  }

  /** Music failed: the Ride carries on in silence and the file says so. */
  private musicFailed(message: string): void {
    const m = this.music;
    if (!m) return;
    this.stopTrack("failed", false);
    m.unsubscribe();
    this.music = null;
    this.stopMusic("failed", message);
  }

  /** Records that planned music is not playing, and from when. */
  private stopMusic(reason: MusicStopReason, message?: string): void {
    const workoutSecond = this.s.workoutSeconds;
    const detail = message === undefined ? {} : { message };
    this.silence = { status: "silent", reason, workoutSecond, ...detail };
    this.logMusic({
      type: "music-stopped",
      ts: this.now(),
      workoutSecond,
      reason,
      ...detail,
    });
  }

  private applyTarget(): void {
    if (this.s.turbo !== "connected" || !this.turbo?.connected) return;
    const target = this.target;
    if (target === this.lastSent) return;
    this.turbo.setTargetPower(target);
    this.lastSent = target;
  }

  private sendLowDefault(): void {
    if (!this.turbo?.connected || this.lastSent === LOW_DEFAULT_WATTS) return;
    this.turbo.setTargetPower(LOW_DEFAULT_WATTS);
    this.lastSent = LOW_DEFAULT_WATTS;
  }

  private stopListening(): void {
    this.unsubscribeTurbo?.();
    this.unsubscribeStrap?.();
    this.unsubscribeTurbo = this.unsubscribeStrap = null;
  }

  private now(): number {
    return this.clock.now();
  }
}
