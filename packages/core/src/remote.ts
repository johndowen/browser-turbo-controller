import { lapTable } from "./lapTable.js";
import type { ActionResult, Ride } from "./ride.js";

export const REMOTE_VERSION = 1;

export type RemoteCommand =
  | "pause"
  | "resume"
  | "lower"
  | "raise"
  | "skip"
  | "lap";

const COMMANDS: readonly RemoteCommand[] = [
  "pause",
  "resume",
  "lower",
  "raise",
  "skip",
  "lap",
];

const asCommand = (value: unknown): RemoteCommand | undefined =>
  COMMANDS.find((command) => command === value);

export interface RemoteStep {
  readonly name: string;
  readonly secondsLeft: number | null;
}

export interface RemoteRideStatus {
  readonly paused: boolean;
  readonly over: boolean;
  readonly adjustment: number;
  readonly lap: number;
  readonly step: RemoteStep | null;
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

export function remoteStatus(ride: Ride | null): RemoteStatus {
  if (!ride) return { v: REMOTE_VERSION, type: "status", ride: null };
  const phase = ride.state.phase;
  return {
    v: REMOTE_VERSION,
    type: "status",
    ride: {
      paused: phase === "paused" || phase === "waiting",
      over: phase === "finished",
      adjustment: ride.state.adjustment,
      lap: ride.state.laps.length,
      step: currentStep(ride),
    },
  };
}

export const encodeRemoteStatus = (status: RemoteStatus): string =>
  JSON.stringify(status);

export const encodeRemoteCommand = (
  command: RemoteCommand,
  lap?: number,
): string =>
  JSON.stringify({ v: REMOTE_VERSION, type: "command", command, lap });

export const encodeUpdateNeeded = (): string =>
  JSON.stringify({ v: REMOTE_VERSION, type: "update" });

export type RemoteMessage =
  | { readonly kind: "status"; readonly status: RemoteStatus }
  | {
      readonly kind: "command";
      readonly command: RemoteCommand;
      readonly lap?: number;
    }
  | { readonly kind: "update-needed" }
  | { readonly kind: "ignored" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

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
    return typeof value.lap === "number"
      ? { kind: "command", command, lap: value.lap }
      : { kind: "command", command };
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
            paused: ride.paused,
            over: ride.over,
            adjustment: ride.adjustment,
            lap: ride.lap,
            step: parseStep(ride.step),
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
      act("Intensity lowered", ride.adjust(-1));
      return true;
    case "raise":
      act("Intensity raised", ride.adjust(1));
      return true;
    case "skip":
      if (lap !== status.lap) return false;
      act("Step skipped", ride.skip());
      return true;
    case "lap":
      if (lap !== status.lap) return false;
      act("Lap added", ride.lap());
      return true;
  }
}
