import type { RideSummary } from "./analysis.js";
import type { RideFingerprint } from "./outdoorStore.js";

export type RideSummaryData = Omit<RideSummary, "id">;
export interface RideInfo {
  readonly id: string;
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly load: number | null;
  readonly source: string;
  readonly name: string;
  readonly summary?: RideSummaryData | null;
}
export const rideInfoFingerprint = (info: RideInfo): RideFingerprint => ({
  ...info,
  loadSource: info.source,
});
export type RideUpload = RideInfo & { readonly lines: readonly string[] };
export interface RideServer {
  upload(ride: RideUpload): Promise<"accepted" | "rejected">;
  list(): Promise<readonly RideInfo[]>;
  download(id: string): Promise<readonly string[] | null>;
  remove(id: string): Promise<void>;
  deleted(): Promise<readonly string[]>;
}

export function fakeRideServer(): RideServer & {
  readonly rows: Map<string, RideInfo>;
  readonly files: Map<string, readonly string[]>;
  readonly tombstones: Set<string>;
  uploads: number;
  failNext: boolean;
  failRemove: boolean;
} {
  const server = {
    rows: new Map<string, RideInfo>(),
    files: new Map<string, readonly string[]>(),
    tombstones: new Set<string>(),
    uploads: 0,
    failNext: false,
    failRemove: false,
    async upload({ lines, ...info }: RideUpload) {
      server.uploads++;
      if (server.tombstones.has(info.id)) return "accepted" as const;
      if (
        !/^[A-Za-z0-9_-]{1,100}$/.test(info.id) ||
        info.source.length > 40 ||
        info.name.length > 200
      )
        return "rejected" as const;
      if (server.failNext) {
        server.failNext = false;
        server.files.set(info.id, lines);
        throw new Error("network down");
      }
      server.files.set(info.id, server.files.get(info.id) ?? lines);
      if (!server.rows.has(info.id)) server.rows.set(info.id, info);
      return "accepted" as const;
    },
    async list() {
      return [...server.rows.values()];
    },
    async download(id: string) {
      return server.rows.has(id) ? (server.files.get(id) ?? null) : null;
    },
    async remove(id: string) {
      if (server.failRemove) throw new Error("network down");
      server.tombstones.add(id);
      server.rows.delete(id);
      server.files.delete(id);
    },
    async deleted() {
      return [...server.tombstones];
    },
  };
  return server;
}
