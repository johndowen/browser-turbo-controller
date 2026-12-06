import type { ServerAdapter } from "./dataEngine.js";
import type { RideInfo, RideUpload } from "./rideSync.js";

export type RideRecordInfo = RideInfo & { readonly version: number };
export interface RecordsRideClient {
  list(): Promise<readonly RideRecordInfo[]>;
  download(id: string): Promise<readonly string[] | null>;
  upload(ride: RideUpload): Promise<number | null>;
  remove(id: string): Promise<void>;
}

export const recordsRideAdapter = (
  client: RecordsRideClient,
): ServerAdapter<RideUpload> => {
  const held = new Map<string, { version: number; ride: RideUpload }>();
  return {
    async pull() {
      const pulled: RideUpload[] = [];
      for (const { version, ...info } of await client.list()) {
        const have = held.get(info.id);
        if (have && have.version === version) {
          pulled.push(have.ride);
          continue;
        }
        const lines = await client.download(info.id);
        if (!lines) continue;
        const ride = { ...info, lines };
        held.set(info.id, { version, ride });
        pulled.push(ride);
      }
      return pulled;
    },
    async push(_kind, rides) {
      for (const ride of rides) {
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
