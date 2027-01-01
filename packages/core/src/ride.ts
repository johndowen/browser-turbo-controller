// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
import type { Device, Reading, Turbo } from "./device.js";
import type { MusicProblem, MusicProvider } from "./music.js";
import type { MusicService } from "./musicService.js";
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
  startingPercentForBpm,
  type WorkoutStep,
} from "./workout.js";

export const LOW_DEFAULT_WATTS = 50;
export const PEDAL_THRESHOLD_WATTS = 20;
const STOPPED_PEDALLING_MS = 5000;
export const MAX_INTENSITY_ADJUSTMENT = 25;
export const MAX_TARGET_WATTS = 32767;
export const HOLD_SETTLE_SECONDS = 60;
export const HOLD_INTERVAL_SECONDS = 30;
export const HOLD_BAND_BPM = 2;
export const HOLD_CHANGE_PERCENT_OF_FTP = 2;
export const HOLD_CEILING_PERCENT_OF_FTP = 120;
export const MIN_TARGET_HEART_RATE = 90;
const MAX_TARGET_HEART_RATE_WITHOUT_THRESHOLD = 180;

export function heartRateCeiling(threshold: number | null): number {
  return threshold === null || threshold <= 0
    ? MAX_TARGET_HEART_RATE_WITHOUT_THRESHOLD
    : Math.max(MIN_TARGET_HEART_RATE, Math.ceil(threshold) - 1);
}
const HOLD_MIN_READINGS = 10;
const LOST_BELOW_BPM = 40;
const LOST_JUMP_BPM = 20;
const SAMPLE_MS = 1000;
const round = (value: number, places: number) =>
  Math.round(value * 10 ** places) / 10 ** places;

export type PauseReason =
  | "rider"
  | "turbo-disconnected"
  | "crash-recovery"
  | "stopped-pedalling";

export type RideEvent =
  | {
      readonly type: "ride-start";
      readonly ts: number;
      readonly name: string;
      readonly text: string;
      readonly ftp: number;
      readonly steps: readonly WorkoutStep[];
      readonly heartRateStrap: boolean;
      readonly powerMeter?: boolean;
      readonly speedModel?: SpeedModel;
      readonly thresholdHeartRate?: number | null;
    }
  | {
      readonly type: "soundtrack-plan";
      readonly ts: number;
      readonly genre: string;
      readonly service?: MusicService;
      readonly entries: readonly SoundtrackEntry[];
    }
  | {
      readonly type: "music-stopped";
      readonly ts: number;
      readonly workoutSecond: number;
      readonly reason: MusicStopReason;
      readonly message?: string;
    }
  | {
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
      readonly speed?: number;
      readonly distance?: number;
      readonly targetHeartRate?: number;
      readonly powerSet?: number;
    }
  | {
      readonly type: "hold";
      readonly ts: number;
      readonly stepIndex: number;
      readonly offsetWatts: number;
      readonly nextEvalSecond: number;
      readonly limit: HoldLimit | null;
    }
  | {
      readonly type: "pause";
      readonly ts: number;
      readonly reason: PauseReason;
    }
  | { readonly type: "resume"; readonly ts: number }
  | { readonly type: "adjust"; readonly ts: number; readonly delta: number }
  | {
      readonly type: "free-ride-target";
      readonly ts: number;
      readonly watts: number;
    }
  | {
      readonly type: "hr-adjust";
      readonly ts: number;
      readonly stepIndex: number;
      readonly delta: number;
    }
  | { readonly type: "skip"; readonly ts: number }
  | { readonly type: "lap"; readonly ts: number }
  | { readonly type: "turbo-drop"; readonly ts: number }
  | { readonly type: "turbo-return"; readonly ts: number }
  | { readonly type: "heart-rate-drop"; readonly ts: number }
  | { readonly type: "heart-rate-return"; readonly ts: number }
  | { readonly type: "finish"; readonly ts: number }
  | { readonly type: "crash-recovery"; readonly ts: number };

export type MusicStopReason = MusicProblem | "unavailable" | "failed";

export type MusicState =
  | { readonly status: "off" }
  | { readonly status: "on" }
  | {
      readonly status: "silent";
      readonly reason: MusicStopReason;
      readonly message?: string;
      readonly workoutSecond: number;
    };

export interface QueuedSong {
  readonly trackId: string;
  readonly title: string | null;
  readonly artist: string | null;
  readonly tier: EnergyTier;
}

export interface SoundtrackQueue {
  readonly now: (QueuedSong & { readonly secondsLeft: number }) | null;
  readonly upcoming: readonly (QueuedSong & {
    readonly startsInSeconds: number;
  })[];
}

export type TrackEnd =
  | "ended"
  | "cut"
  | "workout-over"
  | "ride-over"
  | "failed"
  | "skip"
  | "next-song"
  | "genre-change"
  | "paused"
  | "crash";

export type HoldLimit = "highest";

interface HeartRateHold {
  readonly stepIndex: number;
  readonly offsetWatts: number;
  readonly nextEvalSecond: number;
  readonly settling: boolean;
  readonly limit: HoldLimit | null;
}

interface HeartRateAdjustment {
  readonly stepIndex: number;
  readonly bpm: number;
}

export type RidePhase =
  | "waiting"
  | "riding"
  | "paused"
  | "cooldown"
  | "finished";

export interface RideSample {
  readonly ts: number;
  readonly workoutSecond: number;
  readonly power: number;
  readonly heartRate: number | null;
  readonly cadence: number | null;
  readonly target: number;
  readonly adjustment: number;
  readonly speed: number | null;
  readonly distance: number | null;
  readonly targetHeartRate: number | null;
  readonly powerSet: number | null;
}

export interface Lap {
  readonly kind: "step" | "manual" | "cooldown";
  readonly stepIndex: number | null;
  readonly startSecond: number;
  readonly endSecond: number | null;
  readonly firstSample: number;
  readonly sampleCount: number;
  readonly skipped: boolean;
}

export interface Gap {
  readonly from: number;
  readonly to: number | null;
  readonly reason: PauseReason;
  readonly workoutSecond: number;
  readonly recoveredAt?: number;
}

export type ConnectionState = "connected" | "dropped" | "none";

export interface RideState {
  readonly name: string;
  readonly text: string;
  readonly ftp: number;
  readonly speedModel: SpeedModel | null;
  readonly thresholdHeartRate: number | null;
  readonly distance: number;
  readonly plan: Plan;
  readonly phase: RidePhase;
  readonly pauseReason: PauseReason | null;
  readonly workoutSeconds: number;
  readonly cooldownSeconds: number;
  readonly pedalled: boolean;
  readonly adjustment: number;
  readonly freeRideWatts: number | null;
  readonly hold: HeartRateHold | null;
  readonly heartRateAdjustment: HeartRateAdjustment | null;
  readonly turbo: ConnectionState;
  readonly heartRate: ConnectionState;
  readonly samples: readonly RideSample[];
  readonly laps: readonly Lap[];
  readonly pauses: readonly Gap[];
  readonly lastTs: number;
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
    thresholdHeartRate: event.thresholdHeartRate ?? null,
    distance: 0,
    plan: planWorkout({ steps: event.steps }, event.ftp),
    phase: "waiting",
    pauseReason: null,
    workoutSeconds: 0,
    cooldownSeconds: 0,
    pedalled: false,
    adjustment: 0,
    freeRideWatts: null,
    hold: null,
    heartRateAdjustment: null,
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
      restartHoldWait(s);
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
        targetHeartRate: event.targetHeartRate ?? null,
        powerSet: event.powerSet ?? null,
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
      restartHoldWait(s);
      break;
    }
    case "hold":
      s.hold = {
        stepIndex: event.stepIndex,
        offsetWatts: event.offsetWatts,
        nextEvalSecond: event.nextEvalSecond,
        settling: false,
        limit: event.limit,
      };
      break;
    case "adjust":
      s.adjustment += event.delta;
      break;
    case "free-ride-target":
      s.freeRideWatts = event.watts;
      break;
    case "hr-adjust": {
      const held = s.heartRateAdjustment;
      const before = held?.stepIndex === event.stepIndex ? held.bpm : 0;
      s.heartRateAdjustment = {
        stepIndex: event.stepIndex,
        bpm: before + event.delta,
      };
      break;
    }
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

function restartHoldWait(s: State): void {
  if (s.phase !== "riding") return;
  const index = currentStep(s);
  if (!s.plan.steps[index]?.heartRate) return;
  const held = s.hold?.stepIndex === index ? s.hold : null;
  s.hold = {
    stepIndex: index,
    offsetWatts: held?.offsetWatts ?? 0,
    nextEvalSecond: s.workoutSeconds + HOLD_SETTLE_SECONDS,
    settling: true,
    limit: held?.limit ?? null,
  };
}

function foldEvents(events: readonly RideEvent[]): State {
  const [first, ...rest] = events;
  if (first?.type !== "ride-start")
    throw new Error("A Ride File starts with a ride-start line");
  const s = begin(first);
  for (const event of rest) apply(s, event);
  return s;
}

const EVENT_TYPES: ReadonlySet<string> = new Set<RideEvent["type"]>([
  "ride-start",
  "soundtrack-plan",
  "music-stopped",
  "track-start",
  "track-end",
  "pedal",
  "sample",
  "pause",
  "resume",
  "adjust",
  "free-ride-target",
  "hr-adjust",
  "skip",
  "lap",
  "turbo-drop",
  "turbo-return",
  "heart-rate-drop",
  "heart-rate-return",
  "finish",
  "crash-recovery",
  "hold",
]);

function isRideEvent(value: unknown): value is RideEvent {
  if (typeof value !== "object" || value === null) return false;
  if (!("type" in value) || !("ts" in value)) return false;
  return (
    typeof value.type === "string" &&
    EVENT_TYPES.has(value.type) &&
    typeof value.ts === "number"
  );
}

function parseLine(line: string): RideEvent {
  const parsed: unknown = JSON.parse(line);
  if (!isRideEvent(parsed))
    throw new Error("A Ride File line is not a ride event");
  return parsed;
}

export const parseRideLines = (lines: readonly string[]) =>
  lines.filter((l) => l.trim() !== "").map(parseLine);

export function foldRideFile(lines: readonly string[]): RideState {
  return foldEvents(parseRideLines(lines));
}

export interface HeartRateHoldView {
  readonly targetBpm: number;
  readonly adjustmentBpm: number;
  readonly floorBpm: number;
  readonly ceilingBpm: number;
  readonly startingWatts: number;
  readonly ceilingWatts: number;
  readonly limit: HoldLimit | null;
}

export function heartRateHold(s: RideState): HeartRateHoldView | null {
  if (s.phase !== "riding" && s.phase !== "paused") return null;
  const index = currentStep(s);
  const step = s.plan.steps[index];
  const bpm = step?.heartRate?.targetBpm;
  if (!step || bpm === null || bpm === undefined) return null;
  const held = s.hold?.stepIndex === index ? s.hold : null;
  const adjustmentBpm =
    s.heartRateAdjustment?.stepIndex === index ? s.heartRateAdjustment.bpm : 0;
  const targetBpm = bpm + adjustmentBpm;
  const planned = s.plan.watts?.[step.startSeconds] ?? 0;
  return {
    targetBpm,
    adjustmentBpm,
    floorBpm: MIN_TARGET_HEART_RATE,
    ceilingBpm: heartRateCeiling(s.thresholdHeartRate),
    startingWatts:
      adjustmentBpm === 0 || s.thresholdHeartRate === null
        ? planned
        : (s.ftp * startingPercentForBpm(targetBpm, s.thresholdHeartRate)) /
          100,
    ceilingWatts: holdCeilingWatts(s.ftp),
    limit: held?.limit ?? null,
  };
}

export function holdCeilingText(watts: number): string {
  return `Heart rate is below target at ${HOLD_CEILING_PERCENT_OF_FTP}% of FTP (${watts} W)`;
}

function holdCeilingWatts(ftp: number): number {
  return Math.round((ftp * HOLD_CEILING_PERCENT_OF_FTP) / 100);
}

export const HOLD_STATES = [
  "settling",
  "holding",
  "limit",
  "lost",
  "none",
] as const;
export type HoldState = (typeof HOLD_STATES)[number];

export function holdState(s: RideState): HoldState {
  const hold = heartRateHold(s);
  if (!hold) return "none";
  const problem = heartRateProblem(s);
  if (problem === "lost") return "lost";
  if (problem) return "none";
  if (hold.limit) return "limit";
  return holdSettleSecondsLeft(s) > 0 ? "settling" : "holding";
}

export function holdSettleSecondsLeft(s: RideState): number {
  if (!heartRateHold(s)) return 0;
  const index = currentStep(s);
  const step = s.plan.steps[index];
  if (!step) return 0;
  const held = s.hold?.stepIndex === index ? s.hold : null;
  if (held && !held.settling) return 0;
  const until = held?.nextEvalSecond ?? step.startSeconds + HOLD_SETTLE_SECONDS;
  return Math.max(0, until - s.workoutSeconds);
}

export function holdSettlingText(secondsLeft: number): string {
  const whole = Math.ceil(secondsLeft);
  const clock = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  return `Settling · ${clock} · power holds while heart rate catches up`;
}

export type HeartRateProblem = "lost" | "no-strap" | "no-threshold";

function lostReading(samples: readonly RideSample[], index: number): boolean {
  const bpm = samples[index]?.heartRate ?? null;
  if (bpm === null || bpm < LOST_BELOW_BPM) return true;
  const before = samples[index - 1]?.heartRate ?? null;
  return before !== null && Math.abs(bpm - before) > LOST_JUMP_BPM;
}

export function heartRateProblem(s: RideState): HeartRateProblem | null {
  if (s.phase !== "riding" && s.phase !== "paused") return null;
  const step = s.plan.steps[currentStep(s)];
  if (!step?.heartRate) return null;
  if (s.heartRate === "none") return "no-strap";
  if (step.heartRate.targetBpm === null) return "no-threshold";
  if (s.heartRate === "dropped") return "lost";
  return lostReading(s.samples, s.samples.length - 1) ? "lost" : null;
}

function holdDirection(average: number, targetBpm: number): -1 | 0 | 1 {
  if (average > targetBpm + HOLD_BAND_BPM) return -1;
  if (average < targetBpm - HOLD_BAND_BPM) return 1;
  return 0;
}

export function freeRideActive(s: RideState): boolean {
  return (
    s.phase === "cooldown" ||
    (s.phase === "paused" && s.workoutSeconds >= s.plan.durationSeconds)
  );
}

export function freeRideTarget(s: RideState): number {
  return s.freeRideWatts ?? LOW_DEFAULT_WATTS;
}

export function targetPower(s: RideState): number {
  if (s.phase === "cooldown") return freeRideTarget(s);
  if (s.phase !== "riding") return LOW_DEFAULT_WATTS;
  const planned =
    s.plan.watts![Math.min(s.workoutSeconds, s.plan.durationSeconds - 1)]!;
  const index = currentStep(s);
  const offset = s.hold?.stepIndex === index ? s.hold.offsetWatts : 0;
  const percent = s.plan.steps[index]?.heartRate ? 0 : s.adjustment;
  return Math.round((planned + offset) * (1 + percent / 100));
}

export interface RideFile {
  append(line: string): void;
  lines(): readonly string[];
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
  now(): number;
}

export type ActionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

export type StartResult =
  | { readonly ok: true; readonly ride: Ride }
  | { readonly ok: false; readonly message: string };

export interface RecoverOptions {
  readonly file: RideFile;
  readonly clock: Clock;
  readonly music?: RideOptions["music"];
}

export interface RideOptions {
  readonly id?: string;
  readonly name: string;
  readonly text: string;
  readonly ftp: number | null;
  readonly thresholdHeartRate?: number | null;
  readonly turbo: Turbo;
  readonly heartRateStrap: Device | null;
  readonly powerMeter?: Device | null;
  readonly riderWeight?: number;
  readonly clock: Clock;
  readonly file: RideFile;
  readonly music?: {
    readonly provider: MusicProvider;
    readonly genre: string;
    readonly service?: MusicService;
    readonly sources: MusicSources;
  };
}

interface Playing {
  readonly trackId: string;
  readonly tier: EnergyTier;
  readonly length: number;
  offset: number;
  anchorSecond: number;
  endSecond: number;
  cut: boolean;
  paused: boolean;
  cutBy?: TrackEnd;
}

interface Music {
  readonly provider: MusicProvider;
  readonly sources: MusicSources;
  readonly segments: readonly TierSegment[];
  entries: SoundtrackEntry[];
  readonly played: Set<string>;
  playing: Playing | null;
  riderPaused: boolean;
  unsubscribe: () => void;
}

const OK: ActionResult = { ok: true };
const refuse = (message: string): ActionResult => ({ ok: false, message });

const MUSIC_DUCK_FACTOR = 0.3;

const hasRandomUuid = (
  value: unknown,
): value is { crypto: { randomUUID(): string } } =>
  typeof value === "object" &&
  value !== null &&
  "crypto" in value &&
  typeof value.crypto === "object" &&
  value.crypto !== null &&
  "randomUUID" in value.crypto &&
  typeof value.crypto.randomUUID === "function";

const newRideId = (): string => {
  const scope: unknown = globalThis;
  if (!hasRandomUuid(scope))
    throw new Error("A secure random source is required to start a Ride.");
  return scope.crypto.randomUUID();
};

export class Ride {
  readonly source = "recorded" as const;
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
  private lastMusic: {
    readonly options: NonNullable<RideOptions["music"]>;
    readonly played: Set<string>;
  } | null = null;

  private constructor(
    private readonly s: State,
    private readonly file: RideFile,
    private readonly clock: Clock,
    readonly id: string = newRideId(),
  ) {}

  static start(options: RideOptions): StartResult {
    const parsed = parseWorkout(
      options.text,
      options.thresholdHeartRate ?? null,
    );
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
      thresholdHeartRate: options.thresholdHeartRate ?? null,
    };
    options.file.append(JSON.stringify(event));
    const ride = new Ride(
      begin(event),
      options.file,
      options.clock,
      options.id,
    );
    ride.connectTurbo(options.turbo);
    if (options.heartRateStrap) ride.connectStrap(options.heartRateStrap);
    ride.meter = options.powerMeter ?? null;
    if (options.music && options.music.genre !== "off")
      ride.startMusic(options.music);
    return { ok: true, ride };
  }

  static recover(options: RecoverOptions): StartResult {
    let state: State;
    try {
      state = foldEvents(parseRideLines(options.file.lines()));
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
    for (const line of parseRideLines(options.file.lines())) {
      if (line.type === "track-start") {
        played.add(line.trackId);
        open = line.trackId;
      } else if (line.type === "track-end") open = null;
    }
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

  get musicState(): MusicState {
    if (this.silence) return this.silence;
    return this.music ? { status: "on" } : { status: "off" };
  }

  get musicPlayback(): "playing" | "stopped" | null {
    if (this.silence) return "stopped";
    const m = this.music;
    if (!m) return null;
    if (m.riderPaused) return "stopped";
    return this.s.phase === "riding" && !m.playing ? "stopped" : "playing";
  }

  pauseMusic(): ActionResult {
    const m = this.music;
    if (this.closed || !m) return refuse("There is no music to pause.");
    if (m.riderPaused) return OK;
    m.riderPaused = true;
    this.stopTrack("paused");
    return OK;
  }

  playMusic(): ActionResult {
    if (this.closed || this.s.phase === "finished")
      return refuse("The Ride is over, so music cannot change.");
    const m = this.music;
    if (m) {
      m.riderPaused = false;
      m.entries = buildSoundtrack({
        segments: m.segments,
        sources: m.sources,
        exclude: m.played,
        fromSecond: this.s.workoutSeconds,
      });
      this.syncMusic();
      return OK;
    }
    const last = this.lastMusic;
    if (!last) return refuse("There is no music to play.");
    this.silence = null;
    this.startMusic(last.options, last.played);
    this.syncMusic();
    return OK;
  }

  get soundtrackQueue(): SoundtrackQueue | null {
    const m = this.music;
    if (!m) return null;
    const t = this.s.workoutSeconds;
    const describe = (e: SoundtrackEntry) => {
      const track = m.sources[e.tier].find((x) => x.id === e.trackId);
      return {
        trackId: e.trackId,
        title: track?.title ?? null,
        artist: track?.artist ?? null,
        tier: e.tier,
      };
    };
    const current = m.entries.find(
      (e) => e.startSecond <= t && t < e.endSecond,
    );
    return {
      now: current
        ? { ...describe(current), secondsLeft: current.endSecond - t }
        : null,
      upcoming: m.entries
        .filter((e) => e.startSecond > t)
        .map((e) => ({ ...describe(e), startsInSeconds: e.startSecond - t })),
    };
  }

  setMusic(options: NonNullable<RideOptions["music"]>): ActionResult {
    if (this.closed || this.s.phase === "finished")
      return refuse("The Ride is over, so music cannot change.");
    const played = this.music?.played ?? new Set<string>();
    this.endMusic();
    this.startMusic(options, played);
    if (this.music?.provider.connected) {
      this.music.provider.setVolume(this.musicVolume);
      this.music.provider.setMuted(this.musicMuted);
    }
    this.syncMusic();
    return OK;
  }

  turnMusicOff(): ActionResult {
    if (this.closed || this.s.phase === "finished")
      return refuse("The Ride is over, so music cannot change.");
    this.endMusic();
    this.file.append(
      JSON.stringify({
        type: "soundtrack-plan",
        ts: this.now(),
        genre: "off",
        entries: [],
      } satisfies RideEvent),
    );
    return OK;
  }

  private endMusic(fade = true): void {
    this.stopTrack("genre-change", fade);
    this.music?.unsubscribe();
    this.music = null;
    this.silence = null;
  }

  get musicLevel(): { readonly volume: number; readonly muted: boolean } {
    return { volume: this.musicVolume, muted: this.musicMuted };
  }

  setMusicVolume(volume: number): ActionResult {
    if (!this.music) return refuse("There is no music to adjust.");
    this.musicVolume = Math.min(1, Math.max(0, volume));
    this.music.provider.setVolume(this.musicVolume);
    return OK;
  }

  duckMusic(ducked: boolean): void {
    this.music?.provider.setVolume(
      ducked ? this.musicVolume * MUSIC_DUCK_FACTOR : this.musicVolume,
    );
  }

  setMusicMuted(muted: boolean): ActionResult {
    if (!this.music) return refuse("There is no music to adjust.");
    this.musicMuted = muted;
    this.music.provider.setMuted(muted);
    return OK;
  }

  get target(): number {
    return targetPower(this.s);
  }

  private holdHeartRate(): void {
    const s = this.s;
    if (s.phase !== "riding" || s.heartRate !== "connected") return;
    const index = currentStep(s);
    const step = s.plan.steps[index];
    const hold = heartRateHold(s);
    if (!step || !hold) return;
    const bpm = hold.targetBpm;
    const held = s.hold?.stepIndex === index ? s.hold : null;
    const due = held?.nextEvalSecond ?? step.startSeconds + HOLD_SETTLE_SECONDS;
    if (s.workoutSeconds < due) return;
    if (heartRateProblem(s)) return;
    const from = Math.max(0, s.samples.length - HOLD_INTERVAL_SECONDS);
    const recent: number[] = [];
    for (let i = from; i < s.samples.length; i++) {
      const bpm = s.samples[i]?.heartRate;
      if (typeof bpm === "number" && !lostReading(s.samples, i))
        recent.push(bpm);
    }
    if (recent.length < HOLD_MIN_READINGS) return;
    const average = recent.reduce((a, b) => a + b, 0) / recent.length;
    const planned = s.plan.watts?.[step.startSeconds] ?? 0;
    const change = (s.ftp * HOLD_CHANGE_PERCENT_OF_FTP) / 100;
    const direction = holdDirection(average, bpm);
    const highest = Math.max(0, hold.ceilingWatts - planned);
    const lowest = LOW_DEFAULT_WATTS - planned;
    const offsetWatts = Math.min(
      highest,
      Math.max(lowest, (held?.offsetWatts ?? 0) + direction * change),
    );
    const limit: HoldLimit | null =
      direction > 0 && offsetWatts >= highest ? "highest" : null;
    this.record({
      type: "hold",
      ts: this.now(),
      stepIndex: index,
      offsetWatts,
      nextEvalSecond: s.workoutSeconds + HOLD_INTERVAL_SECONDS,
      limit,
    });
  }

  tick(): void {
    if (this.closed) return;
    const { turbo } = this;
    if (!turbo || this.s.turbo !== "connected") return;
    if (this.s.phase === "waiting") {
      if (this.isPedalling(turbo))
        this.record({ type: "pedal", ts: this.now() });
    } else {
      this.catchUp();
      this.autoPause(turbo);
      this.holdHeartRate();
    }
    this.applyTarget();
  }

  private lowPowerSince: number | null = null;

  private autoPause(turbo: Turbo): void {
    const phase = this.s.phase;
    const pedalling = this.isPedalling(turbo);
    if (phase === "paused") {
      this.lowPowerSince = null;
      if (
        pedalling &&
        (this.s.pauseReason === "stopped-pedalling" ||
          this.s.pauseReason === "turbo-disconnected")
      )
        this.record({ type: "resume", ts: this.now() });
      return;
    }
    if (phase !== "riding" && phase !== "cooldown") return;
    if (pedalling) {
      this.lowPowerSince = null;
      return;
    }
    const now = this.now();
    this.lowPowerSince ??= now;
    if (now - this.lowPowerSince >= STOPPED_PEDALLING_MS) {
      this.lowPowerSince = null;
      this.record({ type: "pause", ts: now, reason: "stopped-pedalling" });
    }
  }

  private isPedalling(turbo: Turbo): boolean {
    const { cadence } = turbo.reading();
    if (cadence !== null) return cadence > 0;
    return (this.powerReading(turbo).power ?? 0) > PEDAL_THRESHOLD_WATTS;
  }

  private powerReading(turbo: Turbo): Reading {
    const reading = turbo.reading();
    const meterPower = this.meter?.connected
      ? this.meter.reading().power
      : null;
    return meterPower === null ? reading : { ...reading, power: meterPower };
  }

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
      const holding = heartRateHold(this.s);
      this.record({
        type: "sample",
        ts: this.s.nextSampleAt,
        power: reading.power ?? 0,
        heartRate,
        cadence: reading.cadence,
        target: this.target,
        adjustment: this.s.adjustment,
        ...(holding
          ? { targetHeartRate: holding.targetBpm, powerSet: this.target }
          : {}),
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

  adjust(delta: number): ActionResult {
    this.catchUp();
    return this.s.plan.steps[currentStep(this.s)]?.heartRate
      ? this.adjustHeartRate(delta)
      : this.adjustIntensity(delta);
  }

  setFreeRideTarget(watts: number): ActionResult {
    this.catchUp();
    if (this.closed || !freeRideActive(this.s))
      return refuse("The target power can be set after the Workout ends.");
    if (!Number.isFinite(watts))
      return refuse("The target power is not a number.");
    const clamped = Math.min(MAX_TARGET_WATTS, Math.max(0, Math.round(watts)));
    return this.act({
      type: "free-ride-target",
      ts: this.now(),
      watts: clamped,
    });
  }

  adjustFreeRide(deltaWatts: number): ActionResult {
    this.catchUp();
    return this.setFreeRideTarget(freeRideTarget(this.s) + deltaWatts);
  }

  adjustHeartRate(delta: number): ActionResult {
    this.catchUp();
    const hold = heartRateHold(this.s);
    if (this.closed || !hold)
      return refuse(
        "Heart rate can only be adjusted during a Heart-rate Step.",
      );
    if (delta !== 1 && delta !== -1)
      return refuse("Heart rate is adjusted in 1 bpm steps.");
    if (delta > 0 && hold.targetBpm >= hold.ceilingBpm) {
      return refuse(
        `The target heart rate is at its ceiling of ${hold.ceilingBpm} bpm.`,
      );
    }
    if (delta < 0 && hold.targetBpm <= hold.floorBpm) {
      return refuse(
        `The target heart rate is at its floor of ${hold.floorBpm} bpm.`,
      );
    }
    return this.act({
      type: "hr-adjust",
      ts: this.now(),
      stepIndex: currentStep(this.s),
      delta,
    });
  }

  adjustIntensity(delta: number): ActionResult {
    this.catchUp();
    if (this.s.plan.steps[currentStep(this.s)]?.heartRate)
      return refuse(
        "Intensity cannot be adjusted during a Heart-rate Step. Adjust the target heart rate instead.",
      );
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

  pairPowerMeter(meter: Device | null): ActionResult {
    if (this.closed) return refuse("There is no Ride in progress.");
    if (meter && !meter.connected)
      return refuse("The power meter is not connected. Try pairing it again.");
    this.meter = meter;
    return OK;
  }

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

  private record(event: RideEvent): void {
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
        ...(options.service ? { service: options.service } : {}),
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
      riderPaused: false,
      unsubscribe: () => {},
    };
    this.lastMusic = { options, played: music.played };
    if (!options.provider.connected) {
      this.stopMusic(options.provider.problem ?? "unavailable");
      return;
    }
    music.unsubscribe = options.provider.onFailure((message) =>
      this.musicFailed(message),
    );
    this.music = music;
  }

  private musicPosition(): number | null {
    const playing = this.music?.playing;
    if (!playing) return null;
    return playing.offset + (this.s.workoutSeconds - playing.anchorSecond);
  }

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

  private syncMusic(): void {
    const m = this.music;
    if (!m) return;
    const { phase, workoutSeconds: t } = this.s;
    const riding = phase === "riding";
    if (!riding && phase !== "paused" && phase !== "waiting") {
      this.stopTrack(phase === "finished" ? "ride-over" : "workout-over");
      return;
    }
    if (phase === "waiting" || m.riderPaused) return;
    const playing = m.playing;
    if (phase === "paused") {
      if (playing && !playing.paused) {
        m.provider.pause();
        playing.paused = true;
      }
      return;
    }
    const at = (second: number) =>
      m.entries.find((e) => e.startSecond <= second && second < e.endSecond);
    const entry = at(t);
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
    m.played.delete(entry.trackId);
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

  private logMusic(event: RideEvent): void {
    this.file.append(JSON.stringify(event));
    apply(this.s, event);
  }

  private musicFailed(message: string): void {
    const m = this.music;
    if (!m) return;
    this.stopTrack("failed", false);
    m.unsubscribe();
    this.music = null;
    this.stopMusic("failed", message);
  }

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
