import type { ServerAdapter, ServerChanges } from "./dataEngine.js";
import type { RideInfo, RideUpload } from "./rideSync.js";

export type RideRecordInfo = RideInfo & { readonly version: number };
export interface RecordsRideClient {
  changes?(since: number | null): Promise<{
    readonly rides: readonly RideRecordInfo[];
    readonly deleted: readonly string[];
    readonly cursor: number;
    readonly full: boolean;
  }>;
  list(): Promise<readonly RideRecordInfo[]>;
  download(id: string): Promise<readonly string[] | null>;
  upload(ride: RideUpload): Promise<number | null>;
  remove(id: string): Promise<void>;
}

export interface SyncPosition {
  load(): Promise<number | null>;
  save(position: number): Promise<void>;
}

export const recordsRideAdapter = (
  client: RecordsRideClient,
  position?: SyncPosition,
): ServerAdapter<RideUpload> => {
  const held = new Map<string, { version: number; ride: RideUpload }>();
  let kept: number | null = null;
  const fetchRides = async (
    infos: readonly RideRecordInfo[],
  ): Promise<RideUpload[]> => {
    const pulled: RideUpload[] = [];
    for (const { version, summary, ...info } of infos) {
      const have = held.get(info.id);
      if (have && have.version === version) {
        pulled.push(have.ride);
        continue;
      }
      if (summary) {
        const ride = { ...info, summary, lines: [] };
        held.set(info.id, { version, ride });
        pulled.push(ride);
        continue;
      }
      const lines = await client.download(info.id);
      if (!lines) continue;
      const ride = { ...info, lines };
      held.set(info.id, { version, ride });
      pulled.push(ride);
    }
    return pulled;
  };
  return {
    pull: async () => fetchRides(await client.list()),
    async pullChanges(): Promise<ServerChanges<RideUpload>> {
      if (!client.changes) {
        return {
          records: await fetchRides(await client.list()),
          deleted: [],
          full: true,
        };
      }
      const since = kept ?? (await position?.load()) ?? null;
      const found = await client.changes(since);
      const records = await fetchRides(found.rides);
      for (const id of found.deleted) held.delete(id);
      return {
        records,
        deleted: found.deleted,
        full: found.full,
        async commit() {
          kept = found.cursor;
          await position?.save(found.cursor);
        },
      };
    },
    async push(_kind, rides) {
      for (const ride of rides) {
        if (ride.lines.length === 0) continue;
        const version = await client.upload(ride);
        if (version !== null) held.set(ride.id, { version, ride });
      }
    },
    async delete(_kind, id) {
      held.delete(id);
      await client.remove(id);
    },
  };
};
