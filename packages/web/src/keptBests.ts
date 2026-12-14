import {
  allRideBests,
  importedServerId,
  isOutdoorRideId,
  type RideBests,
  type RideSummary,
} from "@turbo/core";
import { indexedDbDeviceStore } from "./deviceStore.js";

const BESTS_KEY = "rides.bests";

const isKept = (v: unknown): v is RideBests =>
  typeof v === "object" && v !== null && "id" in v && "bests" in v;

export async function loadAllBests(input: {
  rides: readonly RideSummary[];
  accountRides: readonly RideSummary[];
  read: (id: string) => Promise<readonly string[] | null>;
  download: ((id: string) => Promise<string[] | null>) | undefined;
  area?: string | undefined;
}): Promise<RideBests[]> {
  const own = new Set(
    input.rides.flatMap((r) => [
      r.id,
      isOutdoorRideId(r.id) ? importedServerId(r.id) : r.id,
    ]),
  );
  const remote = input.accountRides.filter((r) => !own.has(r.id));
  const remoteIds = new Set(remote.map((r) => r.id));
  const store = await indexedDbDeviceStore<unknown>(
    undefined,
    input.area,
  ).catch(() => null);
  const saved = store ? await store.load(BESTS_KEY).catch(() => []) : [];
  const result = await allRideBests({
    rides: [...input.rides, ...remote],
    kept: saved.filter(isKept),
    read: (id) =>
      remoteIds.has(id)
        ? (input.download?.(id) ?? Promise.resolve(null))
        : input.read(id),
  });
  await store?.save(BESTS_KEY, result.kept).catch(() => undefined);
  return result.bests;
}
