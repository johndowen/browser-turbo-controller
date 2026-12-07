import {
  type ActivitySource,
  createRidesModule,
  type DateRange,
  type DeletedRides,
  type DeviceStore,
  type FileImport,
  type FitFile,
  type IntervalsCredentials,
  importedServerId,
  importFitFilesOnce,
  isOutdoorRideId,
  markRideDeleted,
  outdoorRideId,
  type RecordsRideClient,
  type RideFileStore,
  type RideRecordInfo,
  type RideUpload,
  readOutdoorRide,
  type SyncResult,
  syncIntervalsIcu,
  type Thresholds,
} from "@turbo/core";
import type { RunnerOptions } from "./workoutSync.js";
import { runner } from "./workoutSync.js";

const ENDPOINT = "/api/records-rides";

const isRecordInfo = (r: unknown): r is RideRecordInfo =>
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
  typeof r.name === "string" &&
  "version" in r &&
  typeof r.version === "number";

const field = (body: unknown, key: string): unknown =>
  typeof body === "object" && body !== null
    ? Object.entries(body).find(([k]) => k === key)?.[1]
    : undefined;

const httpRecordsClient = (
  token: string,
  fetcher: typeof fetch = fetch,
): RecordsRideClient => {
  const headers = { Authorization: `Bearer ${token}` };
  const one = (id: string) => `${ENDPOINT}?id=${encodeURIComponent(id)}`;
  return {
    async list() {
      const response = await fetcher(ENDPOINT, { headers });
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
      const rides = field(await response.json(), "rides");
      return Array.isArray(rides) ? rides.filter(isRecordInfo) : [];
    },
    async changes(since) {
      const url = since === null ? ENDPOINT : `${ENDPOINT}?since=${since}`;
      const response = await fetcher(url, { headers });
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
      const body = await response.json();
      const rides = field(body, "rides");
      const deleted = field(body, "deleted");
      const cursor = field(body, "cursor");
      return {
        rides: Array.isArray(rides) ? rides.filter(isRecordInfo) : [],
        deleted: Array.isArray(deleted)
          ? deleted.filter((d): d is string => typeof d === "string")
          : [],
        cursor: typeof cursor === "number" ? cursor : 0,
        full: since === null || typeof cursor !== "number",
      };
    },
    async download(id) {
      const response = await fetcher(one(id), { headers });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
      const lines = field(await response.json(), "lines");
      return Array.isArray(lines) && lines.every((l) => typeof l === "string")
        ? lines
        : null;
    },
    async upload(ride) {
      const response = await fetcher(ENDPOINT, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(ride),
      });
      if (response.status === 422 || response.status === 400) return null;
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
      const version = field(await response.json(), "version");
      return typeof version === "number" ? version : null;
    },
    async remove(id) {
      const response = await fetcher(one(id), { method: "DELETE", headers });
      if (response.status === 404) return;
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
    },
  };
};

const isFinishLine = (line: string): boolean => {
  try {
    return field(JSON.parse(line), "type") === "finish";
  } catch {
    return false;
  }
};

const wireId = (id: string): string =>
  isOutdoorRideId(id) ? importedServerId(id) : id;

type IntervalsOptions = NonNullable<Parameters<typeof syncIntervalsIcu>[5]>;

let importer:
  | ((
      files: readonly FitFile[],
      thresholds: Thresholds,
      store: RideFileStore,
    ) => Promise<FileImport[]>)
  | null = null;
let intervals:
  | ((
      range: DateRange,
      credentials: IntervalsCredentials | null,
      source: ActivitySource,
      thresholds: Thresholds,
      store: RideFileStore,
      sync?: IntervalsOptions,
    ) => Promise<SyncResult>)
  | null = null;
let deleter: ((id: string) => Promise<void>) | null = null;

export function startRidesSync(
  options: RunnerOptions & {
    store: RideFileStore;
    device: DeviceStore<RideUpload>;
    deleted?: DeletedRides;
  },
): {
  trigger(fresh?: boolean): void;
  delete(id: string): Promise<void>;
  rides: RideFileStore;
  deleted: DeletedRides | undefined;
  subscribe(listener: () => void): () => void;
} {
  const files = options.store;
  const toLocal = new Map<string, string>();
  const view: RideFileStore = {
    async ids() {
      toLocal.clear();
      const ids: string[] = [];
      for (const id of await files.ids()) {
        toLocal.set(wireId(id), id);
        ids.push(wireId(id));
      }
      return ids;
    },
    read: (id) => files.read(toLocal.get(id) ?? id),
    file: (id, lines) => files.file(toLocal.get(id) ?? id, lines),
  };
  let current: RecordsRideClient | null = null;
  const active = (): RecordsRideClient => {
    if (!current) throw new Error("Rides sync has no records client");
    return current;
  };
  const client: RecordsRideClient = {
    list: () => active().list(),
    changes: (since) => {
      const c = active();
      return c.changes
        ? c.changes(since)
        : Promise.reject(new Error("no changes"));
    },
    download: (id) => active().download(id),
    upload: (ride) => active().upload(ride),
    remove: (id) => active().remove(id),
  };
  const held = new Map<string, Promise<readonly RideUpload[]>>();
  const device: DeviceStore<RideUpload> = {
    ...options.device,
    load(kind) {
      let loaded = held.get(kind);
      if (!loaded) {
        loaded = options.device.load(kind);
        held.set(kind, loaded);
        loaded.catch(() => {
          if (held.get(kind) === loaded) held.delete(kind);
        });
      }
      return loaded;
    },
    async save(kind, records) {
      held.delete(kind);
      await options.device.save(kind, records);
      held.set(kind, Promise.resolve(records));
    },
  };
  const rides = createRidesModule({
    files: view,
    device,
    records: client,
  });
  const HELD_IDS = "rideHeldIds.v1";
  const storedIds = (): string[] | null => {
    try {
      const stored: unknown = JSON.parse(
        globalThis.localStorage?.getItem(HELD_IDS) ?? "null",
      );
      return Array.isArray(stored)
        ? stored.filter((i): i is string => typeof i === "string")
        : null;
    } catch {
      return null;
    }
  };
  const remember = (list: readonly RideUpload[]): string[] => {
    const ids = list.map(localId);
    try {
      globalThis.localStorage?.setItem(HELD_IDS, JSON.stringify(ids));
    } catch {}
    return ids;
  };
  const listeners = new Set<() => void>();
  let lastHeld = "";
  const notify = (held: string) => {
    if (held === lastHeld) return;
    lastHeld = held;
    for (const l of listeners) l();
  };
  const localId = (ride: RideUpload): string => {
    const outdoor = readOutdoorRide([...ride.lines]);
    return outdoor ? outdoorRideId(outdoor) : ride.id;
  };
  const screens: RideFileStore = {
    async ids() {
      const ids = new Set(await files.ids());
      const held = new Set([...ids].map(wireId));
      const known = storedIds();
      if (known) {
        for (const id of known) if (!held.has(id) || ids.has(id)) ids.add(id);
      } else for (const id of remember(await rides.list())) ids.add(id);
      return [...ids];
    },
    async summary(id) {
      if (await files.read(toLocal.get(id) ?? id).then((l) => l.length)) {
        return null;
      }
      const ride = (await rides.list()).find((r) => r.id === id);
      return ride?.lines.length === 0 ? (ride.summary ?? null) : null;
    },
    async read(id) {
      const lines = await files.read(toLocal.get(id) ?? id);
      if (lines.length > 0) return lines;
      const held = (await rides.list()).find((r) => localId(r) === id);
      if (!held) return lines;
      const full = held.lines.length > 0 ? held : await rides.open(held.id);
      if (!full) return lines;
      const outdoor = readOutdoorRide([...full.lines]);
      const local = outdoor ? outdoorRideId(outdoor) : full.id;
      const file = files.file(local);
      for (const line of full.lines) file.append(line);
      toLocal.set(full.id, local);
      return [...full.lines];
    },
    file(id, lines) {
      const file = files.file(id, lines);
      return {
        ...file,
        append(line) {
          file.append(line);
          if (!isFinishLine(line) && !readOutdoorRide([line])) return;
          toLocal.set(wireId(id), id);
          void rides
            .finish(wireId(id))
            .then(() => notifyHeld())
            .then(() => trigger())
            .catch(() => {});
        },
      };
    },
  };
  const notifyHeld = async () => {
    const list = await rides.list();
    remember(list);
    notify(JSON.stringify(list.map((r) => r.id).sort()));
  };
  let failures = 0;
  const run = async (): Promise<boolean> => {
    try {
      const wires = await view.ids();
      const held = new Set((await rides.list()).map((r) => r.id));
      const confirmed = new Set<string>();
      for (const wire of held)
        if (await rides.reachedAccount(wire)) confirmed.add(wire);
      for (const wire of wires) if (!held.has(wire)) await rides.finish(wire);
      await rides.sync();
      const after = new Set((await rides.list()).map((r) => r.id));
      for (const wire of confirmed)
        if (!after.has(wire)) files.file(toLocal.get(wire) ?? wire).clear();
      for (const ride of await rides.list()) {
        if (wires.includes(ride.id) || ride.lines.length === 0) continue;
        const outdoor = readOutdoorRide([...ride.lines]);
        const id = outdoor ? outdoorRideId(outdoor) : ride.id;
        if ((await files.ids()).includes(id)) continue;
        const file = files.file(id);
        for (const line of ride.lines) file.append(line);
      }
      failures = 0;
      await notifyHeld();
      return true;
    } catch {
      failures++;
      return false;
    }
  };
  const trigger = runner<RecordsRideClient>(options, {
    kind: "rides",
    sync: {
      sync: async (_userId, server) => {
        current = server;
        return run();
      },
      get retryInMs() {
        return Math.min(2 ** failures * 1000, 60_000);
      },
    },
    server: (token, fetcher) => httpRecordsClient(token, fetcher),
    snapshot: async () =>
      JSON.stringify([
        await files.ids(),
        (await rides.list()).map((r) => r.id).sort(),
      ]),
  });
  const remove = async (id: string): Promise<void> => {
    const wire = wireId(id);
    toLocal.set(wire, id);
    files.file(id).clear();
    if (options.deleted) markRideDeleted(options.deleted, id);
    await rides.delete(wire);
    await notifyHeld();
  };
  deleter = remove;
  intervals = (range, credentials, source, thresholds, _store, sync) =>
    syncIntervalsIcu(range, credentials, source, thresholds, screens, {
      ...sync,
      ...(options.deleted ? { deleted: options.deleted } : {}),
    });
  importer = (found, thresholds) =>
    importFitFilesOnce(found, thresholds, screens, options.deleted);
  return {
    trigger,
    delete: remove,
    rides: screens,
    deleted: options.deleted,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export async function deleteRideThroughRides(
  id: string,
  files: RideFileStore,
): Promise<void> {
  if (deleter) await deleter(id);
  else files.file(id).clear();
}

export async function importFitThroughRides(
  files: readonly FitFile[],
  thresholds: Thresholds,
  store: RideFileStore,
): Promise<FileImport[]> {
  return importer
    ? importer(files, thresholds, store)
    : importFitFilesOnce(files, thresholds, store);
}

export async function syncIntervalsThroughRides(
  range: DateRange,
  credentials: IntervalsCredentials | null,
  source: ActivitySource,
  thresholds: Thresholds,
  store: RideFileStore,
  options?: IntervalsOptions,
): Promise<SyncResult> {
  return intervals
    ? intervals(range, credentials, source, thresholds, store, options)
    : syncIntervalsIcu(range, credentials, source, thresholds, store, options);
}

export const downloadRideFile =
  (token: () => Promise<string | null>, fetcher: typeof fetch = fetch) =>
  async (id: string): Promise<string[] | null> => {
    const t = await token();
    if (!t) return null;
    const response = await fetcher(
      `/api/records-rides?id=${encodeURIComponent(id)}`,
      { headers: { Authorization: `Bearer ${t}` } },
    );
    if (!response.ok) return null;
    const body: unknown = await response.json();
    const lines =
      typeof body === "object" && body !== null && "lines" in body
        ? body.lines
        : null;
    return Array.isArray(lines) && lines.every((l) => typeof l === "string")
      ? lines
      : null;
  };
