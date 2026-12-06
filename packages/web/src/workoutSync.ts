import {
  asSyncedPlan,
  createWorkoutsModule,
  type DeviceStore,
  type LibraryStore,
  memoryWorkoutSyncState,
  type OutboxDelete,
  type PlannedWorkout,
  planShape,
  type RecordsWorkoutClient,
  type RemoteWorkout,
  type SyncedPlan,
  type SyncedWorkout,
  type WorkoutRecord,
  type WorkoutServer,
  WorkoutSync,
  type WorkoutSyncState,
  type WorkoutSyncStateStore,
} from "@turbo/core";
import { type AuthClient, accountEnabled, loadAuth } from "./auth.js";
import {
  plainError,
  registerSyncTrigger,
  type SyncKind,
  setSyncStatus,
} from "./syncStatus.js";

const isRemote = (r: unknown): r is RemoteWorkout =>
  typeof r === "object" &&
  r !== null &&
  "id" in r &&
  typeof r.id === "string" &&
  "deleted" in r &&
  typeof r.deleted === "boolean" &&
  "name" in r &&
  typeof r.name === "string" &&
  "text" in r &&
  typeof r.text === "string" &&
  "at" in r &&
  typeof r.at === "number";
const isRemotePlan = (r: unknown): r is RemoteWorkout<SyncedPlan> =>
  isRemote(r) && "load" in r && (r.load === null || typeof r.load === "number");

const numberMap = (v: object): Record<string, number> =>
  Object.fromEntries(
    Object.entries(v).filter(
      (e): e is [string, number] => typeof e[1] === "number",
    ),
  );

const stateStore = <T extends SyncedWorkout>(
  key: string,
  isRecord: (r: unknown) => r is RemoteWorkout<T>,
): WorkoutSyncStateStore<T> => {
  const fallback = memoryWorkoutSyncState<T>().load();
  return {
    load(): WorkoutSyncState<T> {
      try {
        const v: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
        if (typeof v === "object" && v !== null)
          return {
            stamps:
              "stamps" in v && typeof v.stamps === "object" && v.stamps
                ? numberMap(v.stamps)
                : fallback.stamps,
            outbox:
              "outbox" in v && Array.isArray(v.outbox)
                ? v.outbox.filter(isRecord)
                : fallback.outbox,
            merged:
              "merged" in v && typeof v.merged === "string" ? v.merged : null,
          };
      } catch {}
      return fallback;
    },
    save(state) {
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {}
    },
  };
};

const localStoragePlanState = () =>
  stateStore<SyncedPlan>("plan-sync", isRemotePlan);

const httpServer = <T extends SyncedWorkout>(
  endpoint: string,
  listKey: string,
  isRecord: (r: unknown) => r is RemoteWorkout<T>,
  token: string,
  fetcher: typeof fetch,
): WorkoutServer<T> => {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async push(change) {
      const response = await fetcher(endpoint, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (response.status === 422 || response.status === 400) return "rejected";
      if (!response.ok) throw new Error(`${endpoint} ${response.status}`);
      return "accepted";
    },
    async pull() {
      const response = await fetcher(endpoint, { headers });
      if (!response.ok) throw new Error(`${endpoint} ${response.status}`);
      const body: unknown = await response.json();
      const list =
        typeof body === "object" && body !== null
          ? Object.entries(body).find(([k]) => k === listKey)?.[1]
          : null;
      return Array.isArray(list) ? list.filter(isRecord) : [];
    },
  };
};

const httpPlanServer = (token: string, fetcher: typeof fetch = fetch) =>
  httpServer("/api/plans", "plans", isRemotePlan, token, fetcher);

export interface RunnerOptions {
  onApplied: () => void;
  now?: () => number;
  load?: () => Promise<AuthClient>;
  fetcher?: typeof fetch;
  enabled?: () => boolean;
  signInWaitMs?: (attempt: number) => number;
  timeoutMs?: number;
}
interface SyncOptions extends RunnerOptions {
  store: LibraryStore;
}

const MAX_SIGN_IN_WAITS = 20;
const defaultSignInWait = (attempt: number) =>
  Math.min(1000 * 2 ** attempt, 15_000);

const withTimeout = <T>(work: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      const e = new Error("timeout");
      e.name = "SyncTimeout";
      reject(e);
    }, ms);
    work.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });

export function runner<S>(
  options: RunnerOptions,
  parts: {
    kind: SyncKind;
    sync: {
      sync(userId: string, server: S): Promise<boolean>;
      readonly retryInMs: number;
    };
    server: (token: string, fetcher: typeof fetch) => S;
    snapshot?: () => Promise<string>;
  },
) {
  const load = options.load ?? loadAuth;
  const enabled = options.enabled ?? accountEnabled;
  const signInWait = options.signInWaitMs ?? defaultSignInWait;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const now = options.now ?? Date.now;
  let auth: Promise<AuthClient | null> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waits = 0;
  let lastFailure: unknown = null;
  const observed: typeof fetch = async (input, init) => {
    try {
      const response = await withTimeout(
        (options.fetcher ?? fetch)(input, init),
        timeoutMs,
      );
      if (!response.ok && response.status !== 400 && response.status !== 422)
        lastFailure = new Error(`status ${response.status}`);
      return response;
    } catch (e) {
      lastFailure = e;
      throw e;
    }
  };

  const attempt = () => {
    if (!enabled()) return;
    auth ??= load().then(
      (a) => a,
      () => null,
    );
    clearTimeout(timer);
    void run();
  };
  const trigger = (fresh = false) => {
    if (fresh) auth = null;
    waits = 0;
    attempt();
  };
  const retry = (ms: number) => {
    timer = setTimeout(attempt, ms);
  };
  const run = async () => {
    try {
      const client = await auth;
      const userId = client?.user()?.id;
      const token = userId ? await client?.token() : null;
      if (!userId || !token) {
        if (!client) auth = null;
        if (waits < MAX_SIGN_IN_WAITS) retry(signInWait(waits++));
        else
          setSyncStatus(parts.kind, {
            phase: "never",
            error: "You are not signed in on this device.",
          });
        return;
      }
      waits = 0;
      lastFailure = null;
      setSyncStatus(parts.kind, { phase: "syncing" });
      const before = parts.snapshot ? await parts.snapshot() : null;
      const ok = await parts.sync.sync(userId, parts.server(token, observed));
      if (parts.snapshot && (await parts.snapshot()) !== before)
        options.onApplied();
      if (ok) {
        setSyncStatus(parts.kind, {
          phase: "synced",
          lastSyncedAt: now(),
          error: null,
        });
      } else {
        setSyncStatus(parts.kind, {
          phase: "failed",
          error: lastFailure
            ? plainError(lastFailure)
            : "Some changes could not be sent yet. Trying again.",
        });
        retry(parts.sync.retryInMs);
      }
    } catch (e) {
      setSyncStatus(parts.kind, { phase: "failed", error: plainError(e) });
      retry(parts.sync.retryInMs);
    }
  };
  const regain = () => {
    if (document.visibilityState === "visible") trigger();
  };
  document.addEventListener("visibilitychange", regain);
  window.addEventListener("focus", regain);
  window.addEventListener("online", regain);
  registerSyncTrigger(parts.kind, trigger);
  trigger();
  return trigger;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const storedJson = (storage: StorageLike, key: string): unknown => {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

const isString = (v: unknown): v is string => typeof v === "string";

const isOutboxDelete = (r: unknown): r is OutboxDelete =>
  typeof r === "object" &&
  r !== null &&
  "id" in r &&
  typeof r.id === "string" &&
  "failures" in r &&
  typeof r.failures === "number" &&
  "lastTriedAt" in r &&
  typeof r.lastTriedAt === "number";

const readList = <T>(
  storage: StorageLike,
  key: string,
  guard: (r: unknown) => r is T,
): T[] => {
  const v = storedJson(storage, key);
  return Array.isArray(v) ? v.filter(guard) : [];
};

const readSnapshot = (
  storage: StorageLike,
  key: string,
): Record<string, string> => {
  const v = storedJson(storage, key);
  const snapshot: Record<string, string> = {};
  if (typeof v === "object" && v !== null && !Array.isArray(v))
    for (const [k, value] of Object.entries(v))
      if (isString(value)) snapshot[k] = value;
  return snapshot;
};

const writeJson = (storage: StorageLike, key: string, value: unknown) => {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {}
};

const workoutDevice = (storage: StorageLike): DeviceStore<WorkoutRecord> => ({
  load: async (kind) => readList(storage, `records:${kind}`, isWorkoutRecord),
  save: async (kind, records) => writeJson(storage, `records:${kind}`, records),
  outbox: {
    load: async (key) =>
      readList(storage, `records-outbox:${key}`, isOutboxDelete),
    save: async (key, entries) =>
      writeJson(storage, `records-outbox:${key}`, entries),
  },
  confirmed: {
    load: async (kind) => readSnapshot(storage, `records-confirmed:${kind}`),
    save: async (kind, snapshot) =>
      writeJson(storage, `records-confirmed:${kind}`, snapshot),
  },
});

const ENDPOINT = "/api/records-workouts";

const isWorkoutRecord = (r: unknown): r is WorkoutRecord =>
  typeof r === "object" &&
  r !== null &&
  "id" in r &&
  typeof r.id === "string" &&
  "name" in r &&
  typeof r.name === "string" &&
  "text" in r &&
  typeof r.text === "string" &&
  "at" in r &&
  typeof r.at === "number";

const httpRecordsWorkouts = (
  token: string,
  fetcher: typeof fetch,
): RecordsWorkoutClient => {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async list() {
      const response = await fetcher(ENDPOINT, { headers });
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
      const body: unknown = await response.json();
      const list =
        typeof body === "object" && body !== null
          ? Object.entries(body).find(([k]) => k === "workouts")?.[1]
          : null;
      return Array.isArray(list) ? list.filter(isWorkoutRecord) : [];
    },
    async upload(workout) {
      const response = await fetcher(ENDPOINT, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(workout),
      });
      if (response.status === 422 || response.status === 400) return;
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
    },
    async remove(id) {
      const response = await fetcher(
        `${ENDPOINT}?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers,
        },
      );
      if (response.status === 404) return;
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
    },
  };
};

export function startWorkoutSync(
  options: SyncOptions & { storage?: StorageLike },
): {
  readonly store: LibraryStore;
  trigger(fresh?: boolean): void;
} {
  const raw = options.store;
  const now = options.now ?? Date.now;
  let current: RecordsWorkoutClient | null = null;
  const active = (): RecordsWorkoutClient => {
    if (!current) throw new Error("Workouts sync has no records client");
    return current;
  };
  const engine = createWorkoutsModule({
    device: workoutDevice(options.storage ?? localStorage),
    records: {
      list: () => active().list(),
      upload: (w) => active().upload(w),
      remove: (id) => active().remove(id),
    },
  });
  let queue: Promise<unknown> = Promise.resolve();
  const reconcile = (server: RecordsWorkoutClient): Promise<boolean> => {
    const next = queue.then(() => reconcileNow(server));
    queue = next;
    return next;
  };
  const reconcileNow = async (
    server: RecordsWorkoutClient,
  ): Promise<boolean> => {
    current = server;
    try {
      const known = new Set((await engine.list()).map((w) => w.id));
      for (const w of await raw.listWorkouts())
        if (!known.has(w.id))
          await engine.save({
            id: w.id,
            name: w.name,
            text: w.text,
            at: now(),
          });
      const before = new Set((await engine.list()).map((w) => w.id));
      await engine.sync();
      const after = await engine.list();
      const have = new Map((await raw.listWorkouts()).map((w) => [w.id, w]));
      for (const w of after) {
        const mine = have.get(w.id);
        if (!mine || mine.name !== w.name || mine.text !== w.text)
          await raw.putWorkout({ id: w.id, name: w.name, text: w.text });
      }
      const kept = new Set(after.map((w) => w.id));
      for (const id of before) if (!kept.has(id)) await raw.deleteWorkout(id);
      return true;
    } catch {
      failures++;
      return false;
    }
  };
  let failures = 0;
  const trigger = runner<RecordsWorkoutClient>(options, {
    kind: "workouts",
    sync: {
      sync: async (_userId, server) => {
        const ok = await reconcile(server);
        if (ok) failures = 0;
        return ok;
      },
      get retryInMs() {
        return Math.min(2 ** failures * 1000, 60_000);
      },
    },
    server: (token, fetcher) => httpRecordsWorkouts(token, fetcher),
    snapshot: async () => JSON.stringify(await raw.listWorkouts()),
  });
  const store: LibraryStore = {
    ...raw,
    async putWorkout(workout) {
      await raw.putWorkout(workout);
      await engine.save({
        id: workout.id,
        name: workout.name,
        text: workout.text,
        at: now(),
      });
      trigger();
    },
    async deleteWorkout(id) {
      await raw.deleteWorkout(id);
      await engine.delete(id);
      trigger();
    },
  };
  return { store, trigger };
}

export function startPlanSync(options: SyncOptions): {
  readonly store: LibraryStore;
  trigger(fresh?: boolean): void;
} {
  const raw = options.store;
  const fromPlan = (p: SyncedPlan): PlannedWorkout => ({
    date: p.id,
    name: p.name,
    text: p.text,
    load: p.load,
  });
  const sync = new WorkoutSync<SyncedPlan>({
    state: localStoragePlanState(),
    local: {
      list: async () => (await raw.listPlans()).map(asSyncedPlan),
      put: (p) => raw.putPlan(fromPlan(p)),
      remove: (date) => raw.deletePlan(date),
    },
    now: options.now ?? Date.now,
    shape: planShape,
  });
  const trigger = runner(options, {
    kind: "plans",
    sync,
    server: (token, fetcher) => httpPlanServer(token, fetcher),
    snapshot: async () => JSON.stringify(await raw.listPlans()),
  });
  const store: LibraryStore = {
    ...raw,
    async putPlan(plan) {
      await raw.putPlan(plan);
      sync.saved(asSyncedPlan(plan));
      trigger();
    },
    async deletePlan(date) {
      await raw.deletePlan(date);
      sync.deleted(date);
      trigger();
    },
  };
  return { store, trigger };
}
