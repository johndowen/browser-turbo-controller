import { lapTable } from "./lapTable.js";
import {
  type ActionResult,
  HOLD_STATES,
  type HoldLimit,
  type HoldState,
  heartRateHold,
  holdSettleSecondsLeft,
  holdState,
  MAX_INTENSITY_ADJUSTMENT,
  type Ride,
  targetPower,
} from "./ride.js";
import { heartRateZoneOfBpm } from "./workout.js";
import { ZONES, zoneOf } from "./zones.js";

export const REMOTE_VERSION = 2;

export type RemoteCommand =
  | "pause"
  | "resume"
  | "lower"
  | "raise"
  | "skip"
  | "lap"
  | "volume"
  | "mute"
  | "unmute"
  | "next-song"
  | "coach-on"
  | "coach-off"
  | "coach-volume";

const COMMANDS: readonly RemoteCommand[] = [
  "pause",
  "resume",
  "lower",
  "raise",
  "skip",
  "lap",
  "volume",
  "mute",
  "unmute",
  "next-song",
  "coach-on",
  "coach-off",
  "coach-volume",
];

const asCommand = (value: unknown): RemoteCommand | undefined =>
  COMMANDS.find((command) => command === value);

export interface RemoteStep {
  readonly name: string;
  readonly secondsLeft: number | null;
}

export interface RemoteReadings {
  readonly power: number | null;
  readonly target: number | null;
  readonly heartRate: number | null;
  readonly cadence: number | null;
  readonly zone: string | null;
}

export interface RemoteMusic {
  readonly volume: number;
  readonly muted: boolean;
}

export type RemoteStepKind = "power" | "heart-rate";

export interface RemoteCoach {
  readonly on: boolean;
  readonly volume: number;
}

export interface RemoteCoachControl extends RemoteCoach {
  set(on: boolean | undefined, volume: number | undefined): void;
}

export interface RemoteRideStatus {
  readonly stepKind: RemoteStepKind;
  readonly targetHeartRate: number | null;
  readonly heartRateAdjustment: number;
  readonly canRaise: boolean;
  readonly canLower: boolean;
  readonly hold: HoldState;
  readonly holdLimit: HoldLimit | null;
  readonly holdCeilingWatts: number | null;
  readonly holdSettleSeconds: number;
  readonly readings: RemoteReadings;
  readonly paused: boolean;
  readonly waiting?: boolean;
  readonly over: boolean;
  readonly adjustment: number;
  readonly lap: number;
  readonly step: RemoteStep | null;
  readonly music: RemoteMusic | null;
  readonly coach?: RemoteCoach | null;
}

export interface RemoteStatus {
  readonly v: number;
  readonly type: "status";
  readonly ride: RemoteRideStatus | null;
}

function currentStep(ride: Ride): RemoteStep | null {
  const state = ride.state;
  if (state.phase === "finished") return null;
  if (state.workoutSeconds >= state.plan.durationSeconds)
    return { name: "Cool-down", secondsLeft: null };
  const row = lapTable(state).find((r) => r.status === "current");
  if (!row) return null;
  const repetition = row.repetition
    ? ` ${row.repetition.index}/${row.repetition.count}`
    : "";
  return {
    name: `${row.label || "Step"}${repetition}`,
    secondsLeft: row.startSeconds + row.durationSeconds - state.workoutSeconds,
  };
}

const numberOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function readingsZone(
  state: Ride["state"],
  bpm: number | null,
  planned: number | null | undefined,
): string | null {
  if (heartRateHold(state)) {
    const zone =
      bpm === null ? null : heartRateZoneOfBpm(bpm, state.thresholdHeartRate);
    return zone === null ? null : `Z${zone}`;
  }
  return planned == null ? null : (ZONES[zoneOf(planned)]?.id ?? null);
}

function liveReadings(ride: Ride): RemoteReadings {
  const state = ride.state;
  if (state.phase === "finished")
    return {
      power: null,
      target: null,
      heartRate: null,
      cadence: null,
      zone: null,
    };
  const last = state.samples[state.samples.length - 1];
  const inWorkout =
    state.workoutSeconds < state.plan.durationSeconds && !!state.plan.watts;
  const planned = inWorkout ? state.plan.percent?.[state.workoutSeconds] : null;
  return {
    power: last?.power ?? null,
    target: inWorkout ? targetPower({ ...state, phase: "riding" }) : null,
    heartRate: last?.heartRate ?? null,
    cadence: last?.cadence ?? null,
    zone: readingsZone(state, last?.heartRate ?? null, planned),
  };
}

function adjustability(ride: Ride) {
  const state = ride.state;
  const hold = heartRateHold(state);
  if (hold) {
    return {
      canRaise: hold.targetBpm < hold.ceilingBpm,
      canLower: hold.targetBpm > hold.floorBpm,
    };
  }
  return {
    canRaise: state.adjustment < MAX_INTENSITY_ADJUSTMENT,
    canLower: state.adjustment > -MAX_INTENSITY_ADJUSTMENT,
  };
}

export function remoteStatus(
  ride: Ride | null,
  coach: RemoteCoach | null = null,
): RemoteStatus {
  if (!ride) return { v: REMOTE_VERSION, type: "status", ride: null };
  const phase = ride.state.phase;
  const hold = heartRateHold(ride.state);
  return {
    v: REMOTE_VERSION,
    type: "status",
    ride: {
      stepKind: hold ? "heart-rate" : "power",
      targetHeartRate: hold?.targetBpm ?? null,
      heartRateAdjustment: hold?.adjustmentBpm ?? 0,
      ...adjustability(ride),
      hold: holdState(ride.state),
      holdLimit: hold?.limit ?? null,
      holdCeilingWatts: hold?.ceilingWatts ?? null,
      holdSettleSeconds: holdSettleSecondsLeft(ride.state),
      readings: liveReadings(ride),
      paused: phase === "paused" || phase === "waiting",
      waiting: phase === "waiting",
      over: phase === "finished",
      adjustment: ride.state.adjustment,
      lap: ride.state.laps.length,
      step: currentStep(ride),
      music:
        ride.musicState.status === "on"
          ? { volume: ride.musicLevel.volume, muted: ride.musicLevel.muted }
          : null,
      coach: coach ? { on: coach.on, volume: coach.volume } : null,
    },
  };
}

export const encodeRemoteStatus = (status: RemoteStatus): string =>
  JSON.stringify(status);

export const encodeRemoteCommand = (
  command: RemoteCommand,
  lap?: number,
  value?: number,
): string =>
  JSON.stringify({ v: REMOTE_VERSION, type: "command", command, lap, value });

export const encodeUpdateNeeded = (): string =>
  JSON.stringify({ v: REMOTE_VERSION, type: "update" });

export type RemoteMessage =
  | { readonly kind: "status"; readonly status: RemoteStatus }
  | {
      readonly kind: "command";
      readonly command: RemoteCommand;
      readonly lap?: number;
      readonly value?: number;
    }
  | { readonly kind: "update-needed" }
  | { readonly kind: "ignored" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function parseReadings(value: unknown): RemoteReadings {
  const r = isRecord(value) ? value : {};
  return {
    power: numberOrNull(r.power),
    target: numberOrNull(r.target),
    heartRate: numberOrNull(r.heartRate),
    cadence: numberOrNull(r.cadence),
    zone: typeof r.zone === "string" ? r.zone : null,
  };
}

function parseMusic(music: unknown): RemoteMusic | null {
  if (
    isRecord(music) &&
    typeof music.volume === "number" &&
    typeof music.muted === "boolean"
  )
    return { volume: music.volume, muted: music.muted };
  return null;
}

function parseCoach(coach: unknown): RemoteCoach | null {
  if (
    isRecord(coach) &&
    typeof coach.on === "boolean" &&
    typeof coach.volume === "number"
  )
    return { on: coach.on, volume: coach.volume };
  return null;
}

function parseStep(step: unknown): RemoteStep | null {
  if (
    isRecord(step) &&
    typeof step.name === "string" &&
    (step.secondsLeft === null || typeof step.secondsLeft === "number")
  )
    return { name: step.name, secondsLeft: step.secondsLeft };
  return null;
}

export function parseRemoteMessage(text: string): RemoteMessage {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { kind: "ignored" };
  }
  if (!isRecord(value) || typeof value.v !== "number")
    return { kind: "ignored" };
  if (value.v !== REMOTE_VERSION) return { kind: "update-needed" };
  if (value.type === "update") return { kind: "update-needed" };
  if (value.type === "command") {
    const command = asCommand(value.command);
    if (!command) return { kind: "ignored" };
    const lap = numberOrNull(value.lap);
    const amount = numberOrNull(value.value);
    return {
      kind: "command",
      command,
      ...(lap === null ? {} : { lap }),
      ...(amount === null ? {} : { value: amount }),
    };
  }
  if (value.type === "status") {
    if (value.ride === null)
      return {
        kind: "status",
        status: { v: REMOTE_VERSION, type: "status", ride: null },
      };
    const ride = value.ride;
    if (
      isRecord(ride) &&
      typeof ride.paused === "boolean" &&
      typeof ride.over === "boolean" &&
      typeof ride.adjustment === "number" &&
      typeof ride.lap === "number"
    )
      return {
        kind: "status",
        status: {
          v: REMOTE_VERSION,
          type: "status",
          ride: {
            stepKind: ride.stepKind === "heart-rate" ? "heart-rate" : "power",
            targetHeartRate: numberOrNull(ride.targetHeartRate),
            heartRateAdjustment: numberOrNull(ride.heartRateAdjustment) ?? 0,
            canRaise: ride.canRaise !== false,
            canLower: ride.canLower !== false,
            hold: HOLD_STATES.find((h) => h === ride.hold) ?? "none",
            holdLimit: ride.holdLimit === "highest" ? ride.holdLimit : null,
            holdCeilingWatts: numberOrNull(ride.holdCeilingWatts),
            holdSettleSeconds: numberOrNull(ride.holdSettleSeconds) ?? 0,
            readings: parseReadings(ride.readings),
            paused: ride.paused,
            ...(typeof ride.waiting === "boolean"
              ? { waiting: ride.waiting }
              : {}),
            over: ride.over,
            adjustment: ride.adjustment,
            lap: ride.lap,
            step: parseStep(ride.step),
            music: parseMusic(ride.music),
            coach: parseCoach(ride.coach),
          },
        },
      };
  }
  return { kind: "ignored" };
}

export function applyRemoteCommand(
  ride: Ride,
  command: RemoteCommand,
  act: (label: string, result: ActionResult) => void,
  lap?: number,
  value?: number,
  coach?: RemoteCoachControl | null,
): boolean {
  const status = remoteStatus(ride).ride;
  if (!status || status.over) return false;
  switch (command) {
    case "pause":
      if (status.paused) return false;
      act("Paused", ride.pause());
      return true;
    case "resume":
      if (!status.paused) return false;
      act("Resumed", ride.resume());
      return true;
    case "lower":
      act(
        status.stepKind === "heart-rate"
          ? "Target heart rate lowered"
          : "Intensity lowered",
        ride.adjust(-1),
      );
      return true;
    case "raise":
      act(
        status.stepKind === "heart-rate"
          ? "Target heart rate raised"
          : "Intensity raised",
        ride.adjust(1),
      );
      return true;
    case "skip":
      if (lap !== status.lap) return false;
      act("Step skipped", ride.skip());
      return true;
    case "lap":
      if (lap !== status.lap) return false;
      act("Lap added", ride.lap());
      return true;
    case "volume":
      if (!status.music || value === undefined) return false;
      return music(act, "Volume", () => ride.setMusicVolume(value));
    case "mute":
    case "unmute":
      if (!status.music) return false;
      return music(act, command === "mute" ? "Muted" : "Unmuted", () =>
        ride.setMusicMuted(command === "mute"),
      );
    case "coach-on":
    case "coach-off":
      if (!coach) return false;
      coach.set(command === "coach-on", undefined);
      act(command === "coach-on" ? "Coach on" : "Coach off", { ok: true });
      return true;
    case "coach-volume":
      if (!coach || value === undefined) return false;
      coach.set(undefined, Math.min(1, Math.max(0, value)));
      act("Coach volume", { ok: true });
      return true;
    case "next-song":
      if (!status.music) return false;
      return music(act, "Next song", () => ride.nextSong());
  }
}

function music(
  act: (label: string, result: ActionResult) => void,
  label: string,
  run: () => ActionResult,
): boolean {
  try {
    act(label, run());
  } catch {
    act(label, { ok: false, message: "The music did not respond." });
  }
  return true;
}
