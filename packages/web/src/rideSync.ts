import {
  ImportedRideSync,
  type RideFileStore,
  type RideInfo,
  type RideServer,
  RideSync,
} from "@turbo/core";
import { deletedRides } from "./deletedRides.js";
import type { RunnerOptions } from "./workoutSync.js";
import { runner } from "./workoutSync.js";

const isInfo = (r: unknown): r is RideInfo =>
  typeof r === "object" &&
  r !== null &&
  "id" in r &&
  typeof r.id === "string" &&
  "startedAt" in r &&
  typeof r.startedAt === "number" &&
  "durationSeconds" in r &&
  typeof r.durationSeconds === "number" &&
  "load" in r &&
  (r.load === null || typeof r.load === "number") &&
  "source" in r &&
  typeof r.source === "string" &&
  "name" in r &&
  typeof r.name === "string";

const field = (body: unknown, key: string): unknown =>
  typeof body === "object" && body !== null
    ? Object.entries(body).find(([k]) => k === key)?.[1]
    : undefined;

export const httpRideServer = (
  token: string,
  fetcher: typeof fetch = fetch,
): RideServer => {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async upload(ride) {
      const response = await fetcher("/api/rides", {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(ride),
      });
      if (response.status === 422 || response.status === 400) return "rejected";
      if (!response.ok) throw new Error(`/api/rides ${response.status}`);
      return "accepted";
    },
    async list() {
      const response = await fetcher("/api/rides", { headers });
      if (!response.ok) throw new Error(`/api/rides ${response.status}`);
      const rides = field(await response.json(), "rides");
      return Array.isArray(rides) ? rides.filter(isInfo) : [];
    },
    async download(id) {
      const response = await fetcher(
        `/api/rides?id=${encodeURIComponent(id)}`,
        {
          headers,
        },
      );
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`/api/rides ${response.status}`);
      const lines = field(await response.json(), "lines");
      return Array.isArray(lines) && lines.every((l) => typeof l === "string")
        ? lines
        : null;
    },
    async remove(id) {
      const response = await fetcher(
        `/api/rides?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers,
        },
      );
      if (!response.ok) throw new Error(`/api/rides ${response.status}`);
    },
    async deleted() {
      const response = await fetcher("/api/rides", { headers });
      if (!response.ok) throw new Error(`/api/rides ${response.status}`);
      const ids = field(await response.json(), "deleted");
      return Array.isArray(ids)
        ? ids.filter((x): x is string => typeof x === "string")
        : [];
    },
  };
};

export function startRideSync(
  options: RunnerOptions & { store: RideFileStore },
): { trigger(fresh?: boolean): void } {
  const sync = new RideSync(options.store, deletedRides);
  const trigger = runner<RideServer>(options, {
    kind: "rides",
    sync: {
      sync: (_userId, server) => sync.sync(server),
      get retryInMs() {
        return sync.retryInMs;
      },
    },
    server: (token, fetcher) => httpRideServer(token, fetcher),
    snapshot: async () => JSON.stringify(await options.store.ids()),
  });
  return { trigger };
}

export function startImportedRideSync(
  options: RunnerOptions & { store: RideFileStore },
): { trigger(fresh?: boolean): void } {
  const sync = new ImportedRideSync(options.store, deletedRides);
  const trigger = runner<RideServer>(options, {
    kind: "imported",
    sync: {
      sync: (_userId, server) => sync.sync(server),
      get retryInMs() {
        return sync.retryInMs;
      },
    },
    server: (token, fetcher) => httpRideServer(token, fetcher),
    snapshot: async () => JSON.stringify(await options.store.ids()),
  });
  return { trigger };
}
