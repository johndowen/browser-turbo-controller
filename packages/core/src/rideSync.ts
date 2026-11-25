import { listRides } from "./analysis.js";
import { isImportedServerId } from "./importedRideSync.js";
import {
  isOutdoorRideId,
  isSameRide,
  type RideFingerprint,
} from "./outdoorStore.js";
import { foldRideFile } from "./ride.js";
import type { DeletedRides, RideFileStore } from "./ridefile.js";
import { backoffMs } from "./settingsSync.js";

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
export interface RideServer {
  upload(ride: RideUpload): Promise<"accepted" | "rejected">;
  list(): Promise<readonly RideInfo[]>;
  download(id: string): Promise<readonly string[] | null>;
}

export function fakeRideServer(): RideServer & {
  readonly rows: Map<string, RideInfo>;
  readonly files: Map<string, readonly string[]>;
  uploads: number;
  failNext: boolean;
} {
  const server = {
    rows: new Map<string, RideInfo>(),
    files: new Map<string, readonly string[]>(),
    uploads: 0,
    failNext: false,
    async upload({ lines, ...info }: RideUpload) {
      server.uploads++;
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
  };
  return server;
}

const isFinished = (lines: readonly string[]) => {
  try {
    return foldRideFile(lines).phase === "finished";
  } catch {
    return false;
  }
};

export class RideSync {
  private running: Promise<boolean> | null = null;
  private failures = 0;
  private readonly refused = new Set<string>();

  constructor(
    private readonly store: RideFileStore,
    private readonly deleted?: DeletedRides,
  ) {}

  get retryInMs(): number {
    return backoffMs(this.failures);
  }

  sync(server: RideServer): Promise<boolean> {
    this.running ??= this.run(server)
      .then(
        (ok) => ok,
        () => false,
      )
      .then((ok) => {
        this.failures = ok ? 0 : this.failures + 1;
        this.running = null;
        return ok;
      });
    return this.running;
  }

  private async run(server: RideServer): Promise<boolean> {
    const listed = await server.list();
    const remote = new Set(
      listed.map((r) => r.id).filter((id) => !isImportedServerId(id)),
    );
    const everyLocal = await listRides(this.store);
    const seen: RideFingerprint[] = [...everyLocal];
    const local = everyLocal.filter((r) => !isOutdoorRideId(r.id));
    const localIds = new Set(await this.store.ids());
    let ok = true;
    for (const ride of local) {
      if (remote.has(ride.id) || this.refused.has(ride.id)) continue;
      if (
        listed.some(
          (r) => r.id !== ride.id && isSameRide(rideInfoFingerprint(r), ride),
        )
      )
        continue;
      const lines = await this.store.read(ride.id);
      if (!isFinished(lines)) continue;
      try {
        const result = await server.upload({
          id: ride.id,
          startedAt: ride.startedAt,
          durationSeconds: ride.durationSeconds,
          load: ride.load,
          source: ride.loadSource,
          name: ride.name,
          lines,
        });
        if (result === "rejected") this.refused.add(ride.id);
      } catch {
        ok = false;
      }
    }
    for (const info of listed) {
      const id = info.id;
      if (!remote.has(id) || localIds.has(id) || this.deleted?.has(id))
        continue;
      const incoming = rideInfoFingerprint(info);
      if (seen.some((r) => isSameRide(r, incoming))) continue;
      try {
        const lines = await server.download(id);
        if (!lines || !isFinished(lines)) continue;
        const file = this.store.file(id);
        for (const line of lines) file.append(line);
        seen.push(incoming);
      } catch {
        ok = false;
      }
    }
    return ok;
  }
}
