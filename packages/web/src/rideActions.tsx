import {
  exportFit,
  intervalsIcuUploader,
  isOutdoorRideId,
  type Library,
  type RideSummary,
  readOutdoorRide,
  rebuildWorkout,
  uploadRide,
} from "@turbo/core";
import { useState } from "react";
import { downloadFile, postToIntervals, shownError } from "./storage.js";
import type { WaitingRides } from "./waitingRides.js";

export const STRAVA_UPLOAD_URL = "https://www.strava.com/upload/select";

export const fitName = (ride: RideSummary) =>
  `${ride.name.replace(/[^\w-]+/g, "_")}-${new Date(ride.startedAt).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.fit`;

export type UploadState = { text: string; failed: boolean } | "busy";

export type RideAction =
  | {
      key: "open" | "rideToday" | "download" | "upload" | "delete" | "retry";
      kind: "button";
      label: string;
      apart?: boolean;
      disabled?: boolean;
      run: () => void;
    }
  | { key: "uploaded"; kind: "status"; label: string }
  | { key: "strava"; kind: "link"; label: string; href: string };

export interface RideActionMessage {
  text: string;
  failed: boolean;
}

export function rideActionsFor(
  ride: RideSummary,
  state: {
    isUploaded: boolean;
    upload: UploadState | undefined;
    open: () => void;
    download: () => void;
    startUpload: () => void;
    remove?: () => void;
    retry?: () => void;
    rideToday?: {
      run: () => void;
      busy: boolean;
      failed: boolean;
      reason?: string | undefined;
    };
  },
): { actions: RideAction[]; message: RideActionMessage | null } {
  const actions: RideAction[] = [
    { key: "open", kind: "button", label: "Open", run: state.open },
  ];
  if (state.rideToday && !isOutdoorRideId(ride.id))
    actions.push({
      key: "rideToday",
      kind: "button",
      label: "Ride today",
      disabled: state.rideToday.busy,
      run: state.rideToday.run,
    });
  if (!isOutdoorRideId(ride.id)) {
    actions.push({
      key: "download",
      kind: "button",
      label: "Download .fit",
      run: state.download,
    });
    if (state.isUploaded)
      actions.push({ key: "uploaded", kind: "status", label: "Uploaded" });
    else
      actions.push({
        key: "upload",
        kind: "button",
        disabled: state.upload === "busy",
        label:
          state.upload === undefined || state.upload === "busy"
            ? "Upload to intervals.icu"
            : "Retry Upload",
        run: state.startUpload,
      });
    actions.push({
      key: "strava",
      kind: "link",
      label: "Strava upload page",
      href: STRAVA_UPLOAD_URL,
    });
  }
  if (state.retry)
    actions.push({
      key: "retry",
      kind: "button",
      label: "Retry saving to your account",
      run: state.retry,
    });
  if (state.remove)
    actions.push({
      key: "delete",
      kind: "button",
      apart: true,
      label: "Delete…",
      run: state.remove,
    });
  const todayMessage =
    state.rideToday?.reason !== undefined
      ? { text: state.rideToday.reason, failed: true }
      : state.rideToday?.failed === true
        ? { text: TODAY_FAILED, failed: true }
        : null;
  const message =
    todayMessage ??
    (state.upload && state.upload !== "busy" ? state.upload : null);
  return { actions, message };
}

const TODAY_FAILED =
  "This Ride could not be fetched. Choose Ride today to try again.";

const FETCH_FAILED =
  "This Ride could not be fetched. Try again when you are online.";

export function useRideActions(
  waiting: WaitingRides,
  library: Library,
  onError: (message: string) => void,
  fetchRide?: (id: string) => Promise<string[] | null>,
  today?: {
    onRide: (plan: {
      name: string;
      text: string;
      rebuilt?: boolean;
      smoothed?: readonly { readonly seconds: number; readonly text: string }[];
    }) => void;
    inAccount: (id: string) => boolean;
    ftp: number | null;
  },
) {
  const [todayState, setTodayState] = useState<
    Record<string, "busy" | "failed">
  >({});
  const [todayReason, setTodayReason] = useState<Record<string, string>>({});
  const rideToday = async (ride: RideSummary) => {
    if (!today) return;
    setTodayState((t) => ({ ...t, [ride.id]: "busy" }));
    setTodayReason(({ [ride.id]: _old, ...rest }) => rest);
    try {
      const lines = today.inAccount(ride.id)
        ? ((await fetchRide?.(ride.id)) ?? null)
        : await waiting.lines(ride.id);
      if (!lines) throw new Error(TODAY_FAILED);
      const start: unknown = JSON.parse(lines[0] ?? "");
      const clearBusy = () =>
        setTodayState(({ [ride.id]: _gone, ...rest }) => rest);
      if (
        typeof start === "object" &&
        start !== null &&
        "name" in start &&
        "text" in start &&
        typeof start.name === "string" &&
        typeof start.text === "string"
      ) {
        clearBusy();
        today.onRide({ name: start.name, text: start.text });
        return;
      }
      const read = readOutdoorRide(lines);
      const rebuilt = read
        ? rebuildWorkout(
            read.samples,
            today.ftp ?? 0,
            ride.outdoor ? { smoothingSeconds: 3 } : {},
          )
        : null;
      clearBusy();
      if (rebuilt?.ok) {
        if (read && ride.outdoor) {
          const smoothed = [3, 5, 10, 20, 30].flatMap((seconds) => {
            const one = rebuildWorkout(read.samples, today.ftp ?? 0, {
              smoothingSeconds: seconds,
            });
            return one.ok ? [{ seconds, text: one.text }] : [];
          });
          today.onRide({
            name: ride.name,
            text: rebuilt.text,
            rebuilt: true,
            smoothed,
          });
          return;
        }
        today.onRide({ name: ride.name, text: rebuilt.text, rebuilt: true });
        return;
      }
      setTodayReason((r) => ({
        ...r,
        [ride.id]:
          rebuilt?.reason === "no-ftp"
            ? "Set your FTP in Settings to rebuild a Workout from this Ride."
            : "This Ride has no power to rebuild a Workout from.",
      }));
    } catch {
      setTodayState((t) => ({ ...t, [ride.id]: "failed" }));
    }
  };
  const linesFor = async (id: string): Promise<string[]> => {
    const waitingLines = await waiting.lines(id);
    if (waitingLines) return waitingLines;
    const lines = await fetchRide?.(id).catch(() => null);
    if (!lines) throw new Error(FETCH_FAILED);
    return lines;
  };
  const [uploads, setUploads] = useState<Record<string, UploadState>>({});

  const download = async (ride: RideSummary) => {
    try {
      const bytes = exportFit(await linesFor(ride.id));
      downloadFile(fitName(ride), bytes, "application/octet-stream");
    } catch (e) {
      onError(shownError(e));
    }
  };

  const upload = async (ride: RideSummary) => {
    setUploads((u) => ({ ...u, [ride.id]: "busy" }));
    let outcome: { text: string; failed: boolean };
    try {
      const result = await uploadRide(
        ride.id,
        await linesFor(ride.id),
        fitName(ride),
        library.intervalsCredentials,
        intervalsIcuUploader(postToIntervals),
        library,
      );
      outcome = result.ok
        ? { text: "Uploaded to intervals.icu.", failed: false }
        : { text: result.message, failed: result.reason !== "duplicate" };
    } catch (e) {
      outcome = {
        text: e instanceof Error ? e.message : String(e),
        failed: true,
      };
    }
    setUploads((u) => ({ ...u, [ride.id]: outcome }));
  };

  return (
    ride: RideSummary,
    open: () => void,
    remove?: () => void,
    retry?: () => void,
  ) =>
    rideActionsFor(ride, {
      isUploaded: library.isUploaded(ride.id),
      upload: uploads[ride.id],
      open,
      download: () => void download(ride),
      startUpload: () => void upload(ride),
      ...(today
        ? {
            rideToday: {
              run: () => void rideToday(ride),
              busy: todayState[ride.id] === "busy",
              failed: todayState[ride.id] === "failed",
              reason: todayReason[ride.id],
            },
          }
        : {}),
      ...(remove ? { remove } : {}),
      ...(retry ? { retry } : {}),
    });
}
