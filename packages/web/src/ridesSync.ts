import type { QueryClient } from "@tanstack/react-query";
import {
  type ActivitySource,
  type Analysis,
  createRideOutbox,
  createRidesModule,
  type DateRange,
  type DeviceStore,
  type FileImport,
  type FitFile,
  type IntervalsCredentials,
  importedServerId,
  importFitFilesOnce,
  isOutdoorRideId,
  listRides,
  localDay,
  type RecordsRideClient,
  RIDE_SEND_QUEUE_KEY,
  type RideBests,
  type RideFileStore,
  type RideRecordInfo,
  type RideSyncState,
  type RideUpload,
  readOutdoorRide,
  ServerNotTriedError,
  type SyncResult,
  syncIntervalsIcu,
  type Thresholds,
} from "@turbo/core";
import { markAnswersStale, refreshAnswers } from "./accountAnswers.js";
import type { AccountBestsAnswer } from "./accountBests.js";
import { accountEnabled, loadAuth } from "./auth.js";
import type { FinishSent } from "./finishSave.js";
import type { AccountBandRide } from "./loadBaseline.js";
import type { RunnerOptions } from "./syncRunner.js";
import { runner, WAITING_SENT_WORDS, withTimeout } from "./syncRunner.js";

export { WAITING_SENT_WORDS };

import { plainError, type SyncOutcome, syncRidesNow } from "./syncStatus.js";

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

const REFUSED_FALLBACK = "The server would not accept this Ride.";

export const httpRecordsClient = (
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
    async upload(ride) {
      const response = await fetcher(ENDPOINT, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(ride),
      });
      if (response.status === 422 || response.status === 400) {
        const reason = field(await response.json().catch(() => null), "error");
        return {
          refused:
            typeof reason === "string" && reason !== ""
              ? reason
              : REFUSED_FALLBACK,
        };
      }
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
      const version = field(await response.json(), "version");
      return typeof version === "number" ? version : null;
    },
    async addRoute(id, line) {
      const unreachable =
        "The route could not reach your account. Try again later.";
      const response = await fetcher(
        `${ENDPOINT}?route=${encodeURIComponent(id)}`,
        {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ line }),
        },
      ).catch(() => {
        throw new Error(unreachable);
      });
      if (response.status === 404) return "absent";
      if (!response.ok) throw new Error(unreachable);
      const added = field(await response.json().catch(() => null), "added");
      return added === true ? "added" : "held";
    },
    async remove(id) {
      const response = await fetcher(one(id), { method: "DELETE", headers });
      if (response.status === 404) return;
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
    },
  };
};

const isRouteLine = (line: string): boolean => {
  try {
    return field(JSON.parse(line), "type") === "outdoor-route";
  } catch {
    return false;
  }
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
let retrier: ((id: string) => Promise<void>) | null = null;
let deleter: ((id: string) => Promise<void>) | null = null;
let forgetFailed: (() => void) | null = null;
let stateReader: (() => Promise<Map<string, RideSyncState>>) | null = null;

export const rideSyncStatesThroughRides = async (): Promise<
  Map<string, RideSyncState>
> => (stateReader ? stateReader() : new Map());

let deletedCheck: ((id: string) => Promise<boolean>) | null = null;

export const retryRideThroughRides = async (id: string): Promise<void> => {
  if (retrier) await retrier(id);
};

export const retryWaitingRides = async (): Promise<SyncOutcome> => {
  forgetFailed?.();
  return syncRidesNow();
};

export const rideDeletedThroughRides = async (id: string): Promise<boolean> =>
  deletedCheck ? deletedCheck(id) : false;

const queueListeners = new Set<() => void>();
export function subscribeUploadQueue(listener: () => void): () => void {
  queueListeners.add(listener);
  return () => void queueListeners.delete(listener);
}

export function startRidesSync(
  options: RunnerOptions & {
    store: RideFileStore;
    device: DeviceStore<RideUpload>;
    answers?: QueryClient;
    account?: () => string | null;
  },
): {
  trigger(fresh?: boolean): void;
  delete(id: string): Promise<void>;
  rides: RideFileStore;
  isDeleted(id: string): Promise<boolean>;
  subscribe(listener: () => void): () => void;
  sent(id: string): Promise<FinishSent>;
  resend(id: string): Promise<FinishSent>;
} {
  const files = options.store;
  const sentResults = new Map<string, Promise<FinishSent>>();
  const sentByHook = new Set<string>();
  let queuedOnce = false;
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
  const failedUploads = new Set<string>();
  const accountIds = new Set<string>();
  let accountChanged = false;
  let feedSeen = 0;
  let feedFailed = false;
  let feedError: unknown = null;
  let anyWaiting = false;
  let changedWhole = false;
  let changedFrom: string | null = null;
  const client: RecordsRideClient = {
    list: () => {
      accountChanged = true;
      return active()
        .list()
        .then((got) => {
          accountIds.clear();
          for (const r of got) accountIds.add(r.id);
          return got;
        });
    },
    changes: (since) => {
      const c = active();
      if (!c.changes) return Promise.reject(new Error("no changes"));
      return c.changes(since).then(
        (got) => {
          if (got.rides.length > 0 || got.deleted.length > 0) {
            accountChanged = true;
            feedSeen++;
          }
          if (got.full) accountIds.clear();
          for (const r of got.rides) accountIds.add(r.id);
          for (const d of got.deleted) accountIds.delete(d);
          if (got.deleted.length > 0) changedWhole = true;
          for (const r of got.rides) {
            const day = localDay(r.startedAt);
            if (changedFrom === null || day < changedFrom) changedFrom = day;
          }
          return got;
        },
        (error: unknown) => {
          feedFailed = true;
          feedError = error;
          throw error;
        },
      );
    },
    upload: async (ride) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false)
        throw new Error("The browser is offline");
      if (failedUploads.has(ride.id))
        throw new Error("This Ride's upload already failed in this open");
      failedUploads.add(ride.id);
      const answer = await active().upload(ride);
      if (answer !== null) failedUploads.delete(ride.id);
      return answer;
    },
    remove: (id) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false)
        throw new ServerNotTriedError("The browser is offline");
      if (!current)
        throw new ServerNotTriedError("Rides sync has no records client");
      return current.remove(id);
    },
  };
  const outbox = createRideOutbox({
    files: view,
    queue: options.device.outbox,
    client,
    ready: () => current !== null,
    lock: (run) =>
      typeof navigator !== "undefined" && navigator.locks
        ? navigator.locks.request("btc-rides", run)
        : run(),
  });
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
  const listeners = new Set<() => void>();
  let lastHeld = "";
  let savedFrom: string | null | undefined;
  const notify = (held: string) => {
    if (held === lastHeld) return;
    const first = lastHeld === "";
    lastHeld = held;
    const firstUnsaved = first && savedFrom === undefined;
    const quiet = firstUnsaved && !accountChanged;
    let from = savedFrom;
    if (firstUnsaved && accountChanged && !changedWhole)
      from = changedFrom ?? undefined;
    if (options.answers) refreshAnswers(options.answers, quiet ? null : from);
    for (const l of listeners) l();
    for (const l of queueListeners) l();
  };
  const noteEarliestDay = async (
    id: string,
    lines: string[],
  ): Promise<void> => {
    const one: RideFileStore = {
      ...files,
      read: async () => lines,
      ids: async () => [id],
    };
    const summary = (await listRides(one))[0];
    if (!summary) return;
    const day = localDay(summary.startedAt);
    if (savedFrom === undefined || savedFrom === null || day < savedFrom)
      savedFrom = day;
  };
  const inflight = new Set<Promise<void>>();
  const screens: RideFileStore = {
    ids: () => files.ids(),
    read: (id) => files.read(toLocal.get(id) ?? id),
    file(id, lines) {
      const file = files.file(id, lines);
      return {
        ...file,
        append(line) {
          file.append(line);
          if (
            !isFinishLine(line) &&
            !isRouteLine(line) &&
            !readOutdoorRide([line])
          )
            return;
          toLocal.set(wireId(id), id);
          sentByHook.add(wireId(id));
          if (options.answers) markAnswersStale(options.answers);
          const dayKnown = files
            .read(id)
            .then((lines) => noteEarliestDay(id, lines))
            .catch(() => {});
          const result = dayKnown.then(() => outbox.send(wireId(id)));
          sentResults.set(wireId(id), result);
          const sending = result
            .then(() => notifyHeld())
            .then(() => trigger())
            .catch(() => {});
          inflight.add(sending);
          void sending.then(() => inflight.delete(sending));
        },
      };
    },
  };
  const notifyHeld = async () => {
    const list = await rides.list();
    const queued = await device.outbox.load(RIDE_SEND_QUEUE_KEY);
    const deletions = await device.outbox.load("rides.outbox");
    notify(
      JSON.stringify([
        list.map((r) => r.id).sort(),
        queued.map((q) => q.id).sort(),
        deletions.map((q) => q.id).sort(),
        feedSeen,
      ]),
    );
  };
  const run = async (): Promise<boolean> => {
    try {
      const viewIds = await view.ids();
      if (!queuedOnce) {
        const onAccount = new Set((await active().list()).map((r) => r.id));
        for (const wire of viewIds) {
          if (
            onAccount.has(wire) ||
            sentByHook.has(wire) ||
            (await outbox.state(wire)).kind !== "none" ||
            (await rides.isDeleted(wire))
          )
            continue;
          const lines = await view.read(wire);
          if (!lines.some(isFinishLine) && !readOutdoorRide(lines)) continue;
          await outbox.queue(wire);
        }
        const queuedIds = new Set(
          (await device.outbox.load(RIDE_SEND_QUEUE_KEY)).map((q) => q.id),
        );
        const stored = await device.load("rides");
        const kept = stored.filter(
          (r) => !onAccount.has(r.id) && !queuedIds.has(r.id),
        );
        if (kept.length !== stored.length) await device.save("rides", kept);
        queuedOnce = true;
      }
      feedFailed = false;
      feedError = null;
      const waiting = await outbox.drain();
      await rides.sync();
      await notifyHeld();
      const unsent = await device.outbox.load("rides.outbox");
      anyWaiting = waiting > 0 || unsent.length > 0;
      return !anyWaiting && !feedFailed;
    } catch {
      return false;
    }
  };
  const trigger = runner<RecordsRideClient>(options, {
    busy: () => Promise.all([...inflight]).then(() => undefined),
    kind: "rides",
    reason: () =>
      feedFailed
        ? `Rides from your other devices could not be read: ${plainError(feedError)}`
        : null,
    waiting: () => anyWaiting,
    sync: {
      sync: async (userId, server) => {
        const owner = options.account?.() ?? null;
        if (owner !== null && owner !== userId) return false;
        current = server;
        return run();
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
    const lines = await files.read(id);
    if (lines.length > 0) await noteEarliestDay(id, lines).catch(() => {});
    files.file(id).clear();
    await rides.delete(wire);
    await notifyHeld();
  };
  deleter = remove;
  forgetFailed = () => {
    failedUploads.clear();
    rides.forgetFailedDeletions();
  };
  retrier = async (id) => {
    await outbox.retry(wireId(id));
    for (const l of queueListeners) l();
  };
  deletedCheck = (id) => rides.isDeleted(id);
  stateReader = async () => {
    const found = new Map<string, RideSyncState>();
    for (const id of await files.ids())
      if ((await files.read(id)).length > 0) {
        const s = await outbox.state(wireId(id));
        if (s.kind !== "none") found.set(id, s);
      }
    return found;
  };
  intervals = (range, credentials, source, thresholds, _store, sync) =>
    syncIntervalsIcu(range, credentials, source, thresholds, screens, {
      ...sync,
      isDeleted: (id) => rides.isDeleted(id),
      accountRides: async () => {
        if (!(options.enabled ?? accountEnabled)()) return [];
        const client = await (options.load ?? loadAuth)();
        const token = await client.token();
        if (!client.user() || !token) return [];
        return withTimeout(
          httpRecordsClient(token, options.fetcher).list(),
          options.timeoutMs ?? 30_000,
        );
      },
    });
  importer = (found, thresholds) =>
    importFitFilesOnce(
      found,
      thresholds,
      screens,
      (id) => rides.isDeleted(id),
      async (id, line) => {
        const wire = wireId(id);
        if (!current?.addRoute || !accountIds.has(wire)) return "absent";
        if (line === null) return "held";
        return current.addRoute(wire, line);
      },
      async () => {
        if (!(options.enabled ?? accountEnabled)()) return [];
        const client = await (options.load ?? loadAuth)();
        const token = await client.token();
        if (!client.user() || !token) return [];
        return withTimeout(
          httpRecordsClient(token, options.fetcher).list(),
          options.timeoutMs ?? 30_000,
        );
      },
    );
  return {
    trigger,
    delete: remove,
    rides: screens,
    isDeleted: (id) => rides.isDeleted(id),
    sent: (id) => sentResults.get(wireId(id)) ?? Promise.resolve("empty"),
    resend: async (id) => {
      failedUploads.delete(wireId(id));
      return outbox.send(wireId(id));
    },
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

export const fetchStoredRide =
  (token: () => Promise<string | null>, fetcher: typeof fetch = fetch) =>
  async (id: string): Promise<string[] | null> => {
    const t = await token();
    if (!t) return null;
    const response = await fetcher(
      `/api/records-rides?stored=${encodeURIComponent(id)}`,
      { headers: { Authorization: `Bearer ${t}` } },
    );
    if (!response.ok) return null;
    const body: { lines?: unknown } = await response.json();
    return Array.isArray(body.lines) &&
      body.lines.every((l) => typeof l === "string")
      ? body.lines
      : null;
  };

export interface StoredIndex {
  readonly ids: readonly string[];
  readonly missing: readonly {
    id: string;
    name: string;
    preparing?: boolean;
  }[];
}

export const fetchStoredIndex =
  (token: string, fetcher: typeof fetch = fetch) =>
  async (): Promise<StoredIndex | null> => {
    const response = await fetcher("/api/records-rides?stored=", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    const body: Partial<StoredIndex> = await response.json();
    return Array.isArray(body.ids) && Array.isArray(body.missing)
      ? { ids: body.ids, missing: body.missing }
      : null;
  };

export type AccountRideAnswer =
  | { kind: "found"; analysis: Analysis; hasPower: boolean }
  | { kind: "missing" }
  | { kind: "failed" };

export const fetchAccountRide =
  (token: () => Promise<string | null>, fetcher: typeof fetch = fetch) =>
  async (id: string): Promise<AccountRideAnswer> => {
    try {
      const t = await token();
      if (!t) return { kind: "failed" };
      const response = await fetcher(
        `/api/records-rides?ride=${encodeURIComponent(id)}`,
        { headers: { Authorization: `Bearer ${t}` } },
      );
      if (response.status === 404) return { kind: "missing" };
      if (!response.ok) return { kind: "failed" };
      const body: {
        analysis?: Analysis;
        hasPower?: boolean;
      } = await response.json();
      return body.analysis
        ? {
            kind: "found",
            analysis: body.analysis,
            hasPower: body.hasPower !== false,
          }
        : { kind: "failed" };
    } catch {
      return { kind: "failed" };
    }
  };

export const fetchAccountBests =
  (token: () => Promise<string | null>, fetcher: typeof fetch = fetch) =>
  async (): Promise<AccountBestsAnswer | null> => {
    const t = await token();
    if (!t) return null;
    const response = await fetcher("/api/records-rides?bests=1", {
      headers: { Authorization: `Bearer ${t}` },
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null || !("bests" in body))
      return null;
    const { bests } = body;
    const uncounted = "uncounted" in body ? Number(body.uncounted) : 0;
    return Array.isArray(bests) ? { bests, uncounted } : null;
  };

export const fetchAccountRideBests =
  (token: () => Promise<string | null>, fetcher: typeof fetch = fetch) =>
  async (): Promise<readonly RideBests[] | null> => {
    const t = await token();
    if (!t) return null;
    const response = await fetcher("/api/records-rides?rideBests=1", {
      headers: { Authorization: `Bearer ${t}` },
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null || !("rides" in body))
      return null;
    return Array.isArray(body.rides) ? body.rides : null;
  };

export const fetchAccountBands =
  (token: () => Promise<string | null>, fetcher: typeof fetch = fetch) =>
  async (): Promise<readonly AccountBandRide[] | null> => {
    const t = await token();
    if (!t) return null;
    const response = await fetcher("/api/records-rides?bands=1", {
      headers: { Authorization: `Bearer ${t}` },
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null || !("rides" in body))
      return null;
    return Array.isArray(body.rides) ? body.rides : null;
  };

const FILL_LIMIT = 20;

export async function fillPass(
  token: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  for (;;) {
    const t = await token();
    if (!t) return false;
    const response = await fetcher(`${ENDPOINT}?fill=1&limit=${FILL_LIMIT}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${t}` },
    });
    if (!response.ok) return false;
    const body: unknown = await response.json();
    const filled =
      typeof body === "object" && body !== null && "filled" in body
        ? Number(body.filled)
        : Number.NaN;
    if (!Number.isFinite(filled)) return false;
    if (filled < FILL_LIMIT) return true;
  }
}

export const fetchIncompleteCount = async (
  token: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<number | null> => {
  const t = await token();
  if (!t) return null;
  const response = await fetcher("/api/records-rides?incomplete=1", {
    headers: { Authorization: `Bearer ${t}` },
  });
  if (!response.ok) return null;
  const body: unknown = await response.json();
  const n =
    typeof body === "object" && body !== null && "incomplete" in body
      ? Number(body.incomplete)
      : Number.NaN;
  return Number.isFinite(n) ? n : null;
};

export interface AccountDurabilityRide {
  readonly id: string;
  readonly startedAt: number;
  readonly decoupling: number | null;
  readonly threshold: {
    readonly reps: number;
    readonly minutes: number;
    readonly watts: number;
    readonly rise: number;
  } | null;
}

export const fetchAccountDurability =
  (token: () => Promise<string | null>, fetcher: typeof fetch = fetch) =>
  async (): Promise<readonly AccountDurabilityRide[] | null> => {
    const t = await token();
    if (!t) return null;
    const response = await fetcher("/api/records-rides?durability=1", {
      headers: { Authorization: `Bearer ${t}` },
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null || !("rides" in body))
      return null;
    return Array.isArray(body.rides) ? body.rides : null;
  };
