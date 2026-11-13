import { exportFit } from "./fit.js";

export interface IntervalsCredentials {
  readonly athleteId: string;
  readonly apiKey: string;
}

export type UploadResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason:
        | "no-credentials"
        | "authentication"
        | "network"
        | "duplicate"
        | "rejected";
      readonly message: string;
    };

export interface RideUploader {
  upload(
    fit: Uint8Array<ArrayBuffer>,
    filename: string,
    credentials: IntervalsCredentials,
  ): Promise<UploadResult>;
}

export type IntervalsPost = (request: {
  readonly url: string;
  readonly apiKey: string;
  readonly filename: string;
  readonly body: Uint8Array<ArrayBuffer>;
}) => Promise<{ readonly status: number }>;

const API = "https://intervals.icu/api/v1/athlete";

export function intervalsIcuUploader(post: IntervalsPost): RideUploader {
  return {
    async upload(fit, filename, { athleteId, apiKey }) {
      let status: number;
      try {
        ({ status } = await post({
          url: `${API}/${encodeURIComponent(athleteId)}/activities`,
          apiKey,
          filename,
          body: fit,
        }));
      } catch {
        return {
          ok: false,
          reason: "network",
          message:
            "Could not reach intervals.icu. Check your connection and try again.",
        };
      }
      if (status >= 200 && status < 300) return { ok: true };
      if (status === 401 || status === 403) {
        return {
          ok: false,
          reason: "authentication",
          message:
            "intervals.icu did not accept your athlete ID and API key. Check them in your profile.",
        };
      }
      if (status === 409 || status === 422) {
        return {
          ok: false,
          reason: "duplicate",
          message: "intervals.icu already has this Ride.",
        };
      }
      return {
        ok: false,
        reason: "rejected",
        message: `intervals.icu refused the Upload (HTTP ${status}). Try again later.`,
      };
    },
  };
}

export interface UploadLedger {
  isUploaded(rideId: string): boolean;
  markUploaded(rideId: string): Promise<void>;
}

export async function uploadRide(
  rideId: string,
  lines: readonly string[],
  filename: string,
  credentials: IntervalsCredentials | null,
  uploader: RideUploader,
  ledger: UploadLedger,
): Promise<UploadResult> {
  if (ledger.isUploaded(rideId))
    return {
      ok: false,
      reason: "duplicate",
      message: "This Ride is already uploaded to intervals.icu.",
    };
  if (!credentials) {
    return {
      ok: false,
      reason: "no-credentials",
      message:
        "Add your intervals.icu athlete ID and API key in your profile first.",
    };
  }
  const result = await uploader.upload(exportFit(lines), filename, credentials);
  if (result.ok || result.reason === "duplicate")
    await ledger.markUploaded(rideId);
  return result;
}
