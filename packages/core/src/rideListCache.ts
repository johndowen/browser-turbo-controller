import type { RideSummary } from "./analysis.js";

export interface RideListCache {
  load(): Promise<ReadonlyMap<string, RideSummary>>;
  save(summaries: ReadonlyMap<string, RideSummary>): Promise<void>;
}

export interface CacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = "rideListCache.v1";

export function rideListCacheOn(storage: CacheStorage): RideListCache {
  return {
    async load() {
      try {
        const held = storage.getItem(KEY);
        const entries = held
          ? (JSON.parse(held) as [string, RideSummary][])
          : [];
        return new Map(entries);
      } catch {
        return new Map();
      }
    },
    async save(summaries) {
      try {
        storage.setItem(KEY, JSON.stringify([...summaries]));
      } catch {}
    },
  };
}
