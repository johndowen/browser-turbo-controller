import { listRides } from "./analysis.js";
import {
  isOutdoorRideId,
  isSameRide,
  type RideFingerprint,
} from "./outdoorStore.js";
import { foldRideFile } from "./ride.js";
import {
  type DeletedRides,
  importedServerId,
  isImportedServerId,
  type RideFileStore,
} from "./ridefile.js";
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

const isFinished = (lines: readonly string[]) => {
  try {
    return foldRideFile(lines).phase === "finished";
  } catch {
    return false;
  }
};

export async function reconcileDeletions(
  store: RideFileStore,
  deleted: DeletedRides,
  server: RideServer,
): Promise<boolean> {
  const onServer = new Set(await server.deleted());
  for (const id of onServer) deleted.add(id);
  for (const id of await store.ids())
    if (deleted.has(id) || deleted.has(importedServerId(id)))
      store.file(id).clear();
  let ok = true;
  for (const id of deleted.all()) {
    if (onServer.has(id)) continue;
    try {
      await server.remove(id);
    } catch {
      ok = false;
    }
  }
  return ok;
}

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
    let ok = true;
    if (this.deleted)
      ok = await reconcileDeletions(this.store, this.deleted, server);
    const listed = (await server.list()).filter(
      (r) => !this.deleted?.has(r.id),
    );
    const remote = new Set(
      listed.map((r) => r.id).filter((id) => !isImportedServerId(id)),
    );
    const everyLocal = await listRides(this.store);
    const seen: RideFingerprint[] = [...everyLocal];
    const local = everyLocal.filter((r) => !isOutdoorRideId(r.id));
    const localIds = new Set(await this.store.ids());
    for (const ride of local) {
      if (
        remote.has(ride.id) ||
        this.refused.has(ride.id) ||
        this.deleted?.has(ride.id)
      )
        continue;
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
