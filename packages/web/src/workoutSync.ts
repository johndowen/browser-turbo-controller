import {
  createPlansModule,
  createWorkoutsModule,
  type DeviceStore,
  type LibraryStore,
  type OutboxDelete,
  type PlanRecord,
  type RecordsPlanClient,
  type RecordsWorkoutClient,
  type WorkoutRecord,
} from "@turbo/core";
import { type AuthClient, accountEnabled, loadAuth } from "./auth.js";
import {
  plainError,
  registerSyncTrigger,
  type SyncKind,
  setSyncStatus,
} from "./syncStatus.js";

export interface RunnerOptions {
  onApplied: () => void | Promise<void>;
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

const FOCUS_SYNC_MIN_GAP_MS = 300_000;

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
  let busyFailures = 0;
  let current: AuthClient | null = null;
  let lastSyncedAt: number | null = null;
  const send = async (
    input: Parameters<typeof fetch>[0],
    init: RequestInit | undefined,
  ) => {
    const token = await current?.token();
    if (!token || !init)
      return withTimeout((options.fetcher ?? fetch)(input, init), timeoutMs);
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return withTimeout(
      (options.fetcher ?? fetch)(input, { ...init, headers }),
      timeoutMs,
    );
  };
  const observed: typeof fetch = async (input, init) => {
    try {
      let response = await send(input, init);
      if (response.status === 401) response = await send(input, init);
      if (!response.ok && response.status !== 400 && response.status !== 422) {
        const failure = new Error(`status ${response.status}`);
        lastFailure = failure;
        if (response.status === 503) {
          const body: unknown = await response
            .clone()
            .json()
            .catch(() => null);
          if (
            body &&
            typeof body === "object" &&
            "error" in body &&
            body.error === "storage-unavailable"
          ) {
            failure.name = "StorageUnavailable";
          }
        }
      }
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
  const retryAfterFailure = (normalMs: number) => {
    const text = lastFailure instanceof Error ? lastFailure.message : "";
    if (/\b(503|429)\b/.test(text)) {
      retry(Math.min(30_000 * 2 ** busyFailures, 1_800_000));
      busyFailures++;
    } else {
      busyFailures = 0;
      retry(normalMs);
    }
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
      current = client ?? null;
      setSyncStatus(parts.kind, { phase: "syncing" });
      const before = parts.snapshot ? await parts.snapshot() : null;
      const ok = await parts.sync.sync(userId, parts.server(token, observed));
      if (parts.snapshot && (await parts.snapshot()) !== before)
        options.onApplied();
      if (ok) {
        busyFailures = 0;
        const syncedAt = now();
        lastSyncedAt = syncedAt;
        setSyncStatus(parts.kind, {
          phase: "synced",
          lastSyncedAt: syncedAt,
          error: null,
        });
      } else {
        setSyncStatus(parts.kind, {
          phase: "failed",
          error: lastFailure
            ? plainError(lastFailure)
            : "Some changes could not be sent yet. Trying again.",
        });
        retryAfterFailure(parts.sync.retryInMs);
      }
    } catch (e) {
      setSyncStatus(parts.kind, {
        phase: "failed",
        error: plainError(
          lastFailure instanceof Error &&
            lastFailure.name === "StorageUnavailable"
            ? lastFailure
            : e,
        ),
      });
      retryAfterFailure(parts.sync.retryInMs);
    }
  };
  const regain = () => {
    if (document.visibilityState === "visible" && busyFailures === 0) trigger();
  };
  const regainFocus = () => {
    if (lastSyncedAt !== null && now() - lastSyncedAt < FOCUS_SYNC_MIN_GAP_MS)
      return;
    regain();
  };
  document.addEventListener("visibilitychange", regainFocus);
  window.addEventListener("focus", regainFocus);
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

export const isOutboxDelete = (r: unknown): r is OutboxDelete =>
  typeof r === "object" &&
  r !== null &&
  "id" in r &&
  typeof r.id === "string" &&
  "failures" in r &&
  typeof r.failures === "number" &&
  "lastTriedAt" in r &&
  typeof r.lastTriedAt === "number";

export const readList = <T>(
  storage: StorageLike,
  key: string,
  guard: (r: unknown) => r is T,
): T[] => {
  const v = storedJson(storage, key);
  return Array.isArray(v) ? v.filter(guard) : [];
};

export const readSnapshot = (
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

export const writeJson = (
  storage: StorageLike,
  key: string,
  value: unknown,
) => {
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

export const clearWorkoutSyncState = (
  storage: StorageLike & { removeItem(key: string): void },
): void => {
  for (const key of [
    "records:workouts",
    "records-outbox:workouts.outbox",
    "records-confirmed:workouts",
  ])
    try {
      storage.removeItem(key);
    } catch {}
};

export const clearPlanSyncState = (
  storage: StorageLike & { removeItem(key: string): void },
): void => {
  for (const key of [
    "records:plans",
    "records-outbox:plans.outbox",
    "records-confirmed:plans",
  ])
    try {
      storage.removeItem(key);
    } catch {}
};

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

const isPlanRecord = (r: unknown): r is PlanRecord =>
  typeof r === "object" &&
  r !== null &&
  "date" in r &&
  typeof r.date === "string" &&
  "name" in r &&
  typeof r.name === "string" &&
  "text" in r &&
  typeof r.text === "string" &&
  "load" in r &&
  (r.load === null || typeof r.load === "number") &&
  "at" in r &&
  typeof r.at === "number";

const planDevice = (storage: StorageLike): DeviceStore<PlanRecord> => ({
  load: async (kind) => readList(storage, `records:${kind}`, isPlanRecord),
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

const PLAN_ENDPOINT = "/api/records-plans";

const httpRecordsPlans = (
  token: string,
  fetcher: typeof fetch,
): RecordsPlanClient => {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async list() {
      const response = await fetcher(PLAN_ENDPOINT, { headers });
      if (!response.ok) throw new Error(`${PLAN_ENDPOINT} ${response.status}`);
      const body: unknown = await response.json();
      const list =
        typeof body === "object" && body !== null
          ? Object.entries(body).find(([k]) => k === "plans")?.[1]
          : null;
      return Array.isArray(list) ? list.filter(isPlanRecord) : [];
    },
    async upload(plan) {
      const response = await fetcher(PLAN_ENDPOINT, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(plan),
      });
      if (response.status === 422 || response.status === 400) return;
      if (!response.ok) throw new Error(`${PLAN_ENDPOINT} ${response.status}`);
    },
    async remove(date) {
      const response = await fetcher(
        `${PLAN_ENDPOINT}?id=${encodeURIComponent(date)}`,
        { method: "DELETE", headers },
      );
      if (response.status === 404) return;
      if (!response.ok) throw new Error(`${PLAN_ENDPOINT} ${response.status}`);
    },
  };
};

export function startPlanSync(
  options: SyncOptions & { storage?: StorageLike },
): {
  readonly store: LibraryStore;
  trigger(fresh?: boolean): void;
} {
  const raw = options.store;
  const now = options.now ?? Date.now;
  let current: RecordsPlanClient | null = null;
  const active = (): RecordsPlanClient => {
    if (!current) throw new Error("Plans sync has no records client");
    return current;
  };
  const engine = createPlansModule({
    device: planDevice(options.storage ?? localStorage),
    records: {
      list: () => active().list(),
      upload: (p) => active().upload(p),
      remove: (d) => active().remove(d),
    },
  });
  let queue: Promise<unknown> = Promise.resolve();
  let failures = 0;
  const reconcile = (server: RecordsPlanClient): Promise<boolean> => {
    const next = queue.then(() => reconcileNow(server));
    queue = next;
    return next;
  };
  const reconcileNow = async (server: RecordsPlanClient): Promise<boolean> => {
    current = server;
    try {
      const known = new Set((await engine.list()).map((p) => p.date));
      for (const p of await raw.listPlans())
        if (!known.has(p.date)) await engine.save({ ...p, at: now() });
      const before = new Set((await engine.list()).map((p) => p.date));
      await engine.sync();
      const after = await engine.list();
      const have = new Map((await raw.listPlans()).map((p) => [p.date, p]));
      for (const p of after) {
        const mine = have.get(p.date);
        if (
          !mine ||
          mine.name !== p.name ||
          mine.text !== p.text ||
          mine.load !== p.load
        )
          await raw.putPlan({
            date: p.date,
            name: p.name,
            text: p.text,
            load: p.load,
          });
      }
      const kept = new Set(after.map((p) => p.date));
      for (const d of before) if (!kept.has(d)) await raw.deletePlan(d);
      return true;
    } catch {
      failures++;
      return false;
    }
  };
  const trigger = runner<RecordsPlanClient>(options, {
    kind: "plans",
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
    server: (token, fetcher) => httpRecordsPlans(token, fetcher),
    snapshot: async () => JSON.stringify(await raw.listPlans()),
  });
  const store: LibraryStore = {
    ...raw,
    async putPlan(plan) {
      await raw.putPlan(plan);
      await engine.save({ ...plan, at: now() });
      trigger();
    },
    async deletePlan(date) {
      await raw.deletePlan(date);
      await engine.delete(date);
      trigger();
    },
  };
  return { store, trigger };
}
