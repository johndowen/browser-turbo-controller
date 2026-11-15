import type { ActionResult, Ride } from "./ride.js";

export const REMOTE_VERSION = 1;

export type RemoteCommand = "pause" | "resume";

export interface RemoteRideStatus {
  readonly paused: boolean;
  readonly over: boolean;
}

export interface RemoteStatus {
  readonly v: number;
  readonly type: "status";
  readonly ride: RemoteRideStatus | null;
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
    },
  };
}

export const encodeRemoteStatus = (status: RemoteStatus): string =>
  JSON.stringify(status);

export const encodeRemoteCommand = (command: RemoteCommand): string =>
  JSON.stringify({ v: REMOTE_VERSION, type: "command", command });

export const encodeUpdateNeeded = (): string =>
  JSON.stringify({ v: REMOTE_VERSION, type: "update" });

export type RemoteMessage =
  | { readonly kind: "status"; readonly status: RemoteStatus }
  | { readonly kind: "command"; readonly command: RemoteCommand }
  | { readonly kind: "update-needed" }
  | { readonly kind: "ignored" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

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
    return value.command === "pause" || value.command === "resume"
      ? { kind: "command", command: value.command }
      : { kind: "ignored" };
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
      typeof ride.over === "boolean"
    )
      return {
        kind: "status",
        status: {
          v: REMOTE_VERSION,
          type: "status",
          ride: { paused: ride.paused, over: ride.over },
        },
      };
  }
  return { kind: "ignored" };
}

export function applyRemoteCommand(
  ride: Ride,
  command: RemoteCommand,
  act: (label: string, result: ActionResult) => void,
): boolean {
  const status = remoteStatus(ride).ride;
  if (!status || status.over) return false;
  if (command === "pause") {
    if (status.paused) return false;
    act("Paused", ride.pause());
    return true;
  }
  if (!status.paused) return false;
  act("Resumed", ride.resume());
  return true;
}
