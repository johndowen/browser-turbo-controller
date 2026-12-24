import { type OutboxDelete, type SaveAnswer, saveWithTries } from "@turbo/core";
import { type AuthClient, accountEnabled, loadAuth } from "./auth.js";
import {
  plainError,
  registerSyncRun,
  registerSyncTrigger,
  type SyncKind,
  type SyncOutcome,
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
  wait?: (ms: number) => Promise<void>;
}
const SIGN_IN_CHECKS = 3;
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
    };
    server: (token: string, fetcher: typeof fetch) => S;
    snapshot?: () => Promise<string>;
    busy?: () => Promise<void>;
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
  let running = false;
  let pending = false;
  let lastReason: string | null = null;
  let lastFailure: unknown = null;
  let current: AuthClient | null = null;
  const waiters: {
    started: boolean;
    resolve: (o: SyncOutcome) => void;
  }[] = [];
  const settleWaiters = (o: SyncOutcome) => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      if (w?.started) {
        waiters.splice(i, 1);
        w.resolve(o);
      }
    }
  };
  let runUser: string | null = null;
  let lastSyncedAt: number | null = null;
  const send = async (
    input: Parameters<typeof fetch>[0],
    init: RequestInit | undefined,
  ) => {
    if (runUser !== null && current?.user()?.id !== runUser)
      throw new Error("account changed");
    const token = await current?.token();
    if (runUser !== null && current?.user()?.id !== runUser)
      throw new Error("account changed");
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
    if (running) {
      pending = true;
      for (const w of waiters) w.started = false;
      endWait?.();
      return;
    }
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
  let endWait: (() => void) | null = null;
  const wait =
    options.wait ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          endWait = null;
          resolve();
        };
        endWait = done;
        timer = setTimeout(done, ms);
      }));
  const once = async (
    client: AuthClient,
    userId: string,
  ): Promise<SaveAnswer<true>> => {
    try {
      const token = await client.token();
      if (!token) return { kind: "failed" };
      lastFailure = null;
      lastReason = null;
      current = client;
      runUser = userId;
      setSyncStatus(parts.kind, { phase: "syncing" });
      const before = parts.snapshot ? await parts.snapshot() : null;
      const ok = await parts.sync.sync(userId, parts.server(token, observed));
      if (parts.snapshot && (await parts.snapshot()) !== before)
        options.onApplied();
      if (ok) {
        const syncedAt = now();
        lastSyncedAt = syncedAt;
        setSyncStatus(parts.kind, {
          phase: "synced",
          lastSyncedAt: syncedAt,
          error: null,
        });
        return { kind: "saved", value: true };
      }
      lastReason = lastFailure ? plainError(lastFailure) : null;
      setSyncStatus(parts.kind, {
        phase: "failed",
        error:
          lastReason ?? "Some changes could not be sent yet. Trying again.",
      });
      return { kind: "failed" };
    } catch (e) {
      lastReason = plainError(
        lastFailure instanceof Error &&
          lastFailure.name === "StorageUnavailable"
          ? lastFailure
          : e,
      );
      setSyncStatus(parts.kind, { phase: "failed", error: lastReason });
      return { kind: "failed" };
    }
  };
  const run = async () => {
    running = true;
    try {
      do {
        pending = false;
        await go();
      } while (pending);
    } finally {
      running = false;
    }
  };
  const go = async () => {
    for (const w of waiters) w.started = true;
    await parts.busy?.();
    const outcome = await attemptGo();
    if (outcome) settleWaiters(outcome);
  };
  const attemptGo = async (): Promise<SyncOutcome | null> => {
    let client: AuthClient | null | undefined;
    let userId: string | undefined;
    try {
      client = await auth;
      userId = client?.user()?.id;
      const token = userId ? await client?.token() : null;
      if (!client || !userId || !token) {
        if (!client) auth = null;
        if (waits < SIGN_IN_CHECKS - 1) {
          retry(signInWait(waits++));
          return null;
        }
        setSyncStatus(parts.kind, {
          phase: "never",
          error: "You are not signed in on this device.",
        });
        return { ok: false, reason: "You are not signed in on this device." };
      }
    } catch (e) {
      setSyncStatus(parts.kind, { phase: "failed", error: plainError(e) });
      return { ok: false, reason: plainError(e) };
    }
    waits = 0;
    const signedIn = client;
    const id = userId;
    const result = await saveWithTries(() => once(signedIn, id), { wait });
    if (result.ok) return { ok: true };
    const reason = `${lastReason ? `${lastReason} ` : ""}Some changes are waiting to be sent. Use Sync now to try again.`;
    if (!result.refused)
      setSyncStatus(parts.kind, { phase: "failed", error: reason });
    return { ok: false, reason: lastReason ?? reason };
  };
  const regain = () => {
    if (document.visibilityState === "visible") trigger();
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
  registerSyncRun(
    parts.kind,
    () =>
      new Promise<SyncOutcome>((resolve) => {
        if (!enabled()) {
          resolve({
            ok: false,
            reason: "You are not signed in on this device.",
          });
          return;
        }
        waiters.push({ started: false, resolve });
        trigger(true);
      }),
  );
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
