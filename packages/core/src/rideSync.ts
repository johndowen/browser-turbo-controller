import type { RideFingerprint } from "./outdoorStore.js";

export interface RideInfo {
  readonly id: string;
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly load: number | null;
  readonly source: string;
  readonly name: string;
}
export const rideInfoFingerprint = (info: RideInfo): RideFingerprint => ({
  ...info,
  loadSource: info.source,
});
export type RideUpload = RideInfo & { readonly lines: readonly string[] };
