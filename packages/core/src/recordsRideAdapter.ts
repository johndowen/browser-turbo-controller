import type { ServerAdapter, ServerChanges } from "./dataEngine.js";
import type { RideInfo, RideUpload } from "./rideSync.js";

export type RideRecordInfo = RideInfo & {
  readonly version: number;
  readonly fileMissing?: boolean;
};
export interface RecordsRideClient {
  changes?(since: number | null): Promise<{
    readonly rides: readonly RideRecordInfo[];
    readonly deleted: readonly string[];
    readonly cursor: number;
    readonly full: boolean;
  }>;
  list(): Promise<readonly RideRecordInfo[]>;
  download?(id: string): Promise<readonly string[] | null>;
  upload(
    ride: RideUpload,
  ): Promise<number | null | { readonly refused: string }>;
  remove(id: string): Promise<void>;
  addRoute?(id: string, line: string): Promise<"added" | "held" | "absent">;
}

export interface SyncPosition {
  load(): Promise<number | null>;
  save(position: number): Promise<void>;
}

export const recordsRideAdapter = (
  client: RecordsRideClient,
  position?: SyncPosition,
  refusals?: {
    readonly skip: (ride: RideUpload) => boolean;
    readonly refused: (id: string, reason: string) => void;
  },
): ServerAdapter<RideUpload> => {
  const held = new Map<string, { version: number; ride: RideUpload }>();
  let kept: number | null = null;
  const fetchRides = async (
    infos: readonly RideRecordInfo[],
  ): Promise<RideUpload[]> => {
    const pulled: RideUpload[] = [];
    for (const { version, summary, fileMissing: _missing, ...info } of infos) {
      const have = held.get(info.id);
      if (have && have.version === version) {
        pulled.push(have.ride);
        continue;
      }
      const ride = summary
        ? { ...info, summary, lines: [] }
        : { ...info, lines: [] };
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
      const refused: string[] = [];
      for (const ride of rides) {
        if (ride.lines.length === 0) continue;
        if (refusals?.skip(ride)) {
          refused.push(ride.id);
          continue;
        }
        const version = await client.upload(ride);
        if (typeof version === "object" && version !== null) {
          refusals?.refused(ride.id, version.refused);
          refused.push(ride.id);
        } else if (version !== null) held.set(ride.id, { version, ride });
      }
      return { refused };
    },
    async delete(_kind, id) {
      held.delete(id);
      await client.remove(id);
    },
  };
};
