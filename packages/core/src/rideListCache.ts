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

function isEntry(value: unknown): value is [string, RideSummary] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "string" &&
    typeof value[1] === "object" &&
    value[1] !== null
  );
}

export function rideListCacheOn(storage: CacheStorage): RideListCache {
  return {
    async load() {
      try {
        const held = storage.getItem(KEY);
        const entries: unknown = held ? JSON.parse(held) : [];
        return new Map(Array.isArray(entries) ? entries.filter(isEntry) : []);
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
