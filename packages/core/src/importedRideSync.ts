import { listRides } from "./analysis.js";
import {
  isOutdoorRideId,
  outdoorRideId,
  readOutdoorRide,
  startsSameRide,
} from "./outdoorStore.js";
import type { RideFileStore } from "./ridefile.js";
import type { RideInfo, RideServer } from "./rideSync.js";
import { backoffMs } from "./settingsSync.js";

export const IMPORTED_PREFIX = "imp_";
const MAX_NAME = 200;

export function importedServerId(localId: string): string {
  let a = 0x811c9dc5;
  let b = 5381;
  let c = 0x9747b28c;
  for (let i = 0; i < localId.length; i++) {
    const code = localId.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = (Math.imul(b, 33) ^ code) >>> 0;
    c = Math.imul(c ^ code, 0x85ebca6b) >>> 0;
    c = (c ^ (c >>> 13)) >>> 0;
  }
  const hex = (n: number) => n.toString(16).padStart(8, "0");
  return `${IMPORTED_PREFIX}${hex(a)}${hex(b)}${hex(c)}`;
}

export const isImportedServerId = (id: string): boolean =>
  id.startsWith(IMPORTED_PREFIX);

export class ImportedRideSync {
  private running: Promise<boolean> | null = null;
  private failures = 0;
  private readonly refused = new Set<string>();

  constructor(private readonly store: RideFileStore) {}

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
    const remote = new Set(listed.map((r) => r.id).filter(isImportedServerId));
    const starts = (await listRides(this.store)).map((r) => r.startedAt);
    const localIds = (await this.store.ids()).filter(isOutdoorRideId);
    const stored = new Set(localIds);
    const known = new Set<string>();
    let ok = true;
    for (const id of localIds) {
      const serverId = importedServerId(id);
      known.add(serverId);
      if (remote.has(serverId) || this.refused.has(serverId)) continue;
      const lines = await this.store.read(id);
      const ride = readOutdoorRide(lines);
      if (!ride) continue;
      if (
        listed.some(
          (r) =>
            r.id !== serverId && startsSameRide(r.startedAt, ride.startedAt),
        )
      )
        continue;
      const info: RideInfo = {
        id: serverId,
        startedAt: ride.startedAt,
        durationSeconds: ride.summary.durationSeconds,
        load: ride.load.load,
        source: "imported",
        name: (ride.name ?? "").slice(0, MAX_NAME),
      };
      try {
        const result = await server.upload({ ...info, lines });
        if (result === "rejected") this.refused.add(serverId);
      } catch {
        ok = false;
      }
    }
    for (const { id: serverId, startedAt } of listed) {
      if (!remote.has(serverId) || known.has(serverId)) continue;
      if (starts.some((t) => startsSameRide(t, startedAt))) continue;
      try {
        const lines = await server.download(serverId);
        const ride = lines && readOutdoorRide(lines);
        if (!lines || !ride) continue;
        const id = outdoorRideId(ride);
        if (stored.has(id)) continue;
        const file = this.store.file(id);
        for (const line of lines) file.append(line);
        stored.add(id);
        starts.push(startedAt);
      } catch {
        ok = false;
      }
    }
    return ok;
  }
}
