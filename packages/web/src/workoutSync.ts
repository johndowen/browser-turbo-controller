import {
  type LibraryStore,
  type LocalWorkouts,
  memoryWorkoutSyncState,
  type RemoteWorkout,
  type WorkoutServer,
  WorkoutSync,
  type WorkoutSyncState,
  type WorkoutSyncStateStore,
} from "@turbo/core";
import { type AuthClient, accountEnabled, loadAuth } from "./auth.js";

const STATE_KEY = "workout-sync";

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

const numberMap = (v: object): Record<string, number> =>
  Object.fromEntries(
    Object.entries(v).filter(
      (e): e is [string, number] => typeof e[1] === "number",
    ),
  );

export const localStorageWorkoutState = (): WorkoutSyncStateStore => {
  const fallback = memoryWorkoutSyncState().load();
  return {
    load(): WorkoutSyncState {
      try {
        const v: unknown = JSON.parse(
          localStorage.getItem(STATE_KEY) ?? "null",
        );
        if (typeof v === "object" && v !== null)
          return {
            stamps:
              "stamps" in v && typeof v.stamps === "object" && v.stamps
                ? numberMap(v.stamps)
                : fallback.stamps,
            outbox:
              "outbox" in v && Array.isArray(v.outbox)
                ? v.outbox.filter(isRemote)
                : fallback.outbox,
            merged:
              "merged" in v && typeof v.merged === "string" ? v.merged : null,
          };
      } catch {}
      return fallback;
    },
    save(state) {
      try {
        localStorage.setItem(STATE_KEY, JSON.stringify(state));
      } catch {}
    },
  };
};

export const httpWorkoutServer = (
  token: string,
  fetcher: typeof fetch = fetch,
): WorkoutServer => {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async push(change) {
      const response = await fetcher("/api/workouts", {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (response.status === 422 || response.status === 400) return "rejected";
      if (!response.ok) throw new Error(`workouts ${response.status}`);
      return "accepted";
    },
    async pull() {
      const response = await fetcher("/api/workouts", { headers });
      if (!response.ok) throw new Error(`workouts ${response.status}`);
      const body: unknown = await response.json();
      const list =
        typeof body === "object" && body !== null && "workouts" in body
          ? body.workouts
          : null;
      return Array.isArray(list) ? list.filter(isRemote) : [];
    },
  };
};

export function startWorkoutSync(options: {
  store: LibraryStore;
  onApplied: () => void;
  now?: () => number;
  load?: () => Promise<AuthClient>;
  fetcher?: typeof fetch;
  enabled?: () => boolean;
}): { readonly store: LibraryStore; trigger(fresh?: boolean): void } {
  const raw = options.store;
  const load = options.load ?? loadAuth;
  const enabled = options.enabled ?? accountEnabled;
  const local: LocalWorkouts = {
    list: () => raw.listWorkouts(),
    put: (w) => raw.putWorkout(w),
    remove: (id) => raw.deleteWorkout(id),
  };
  const sync = new WorkoutSync({
    state: localStorageWorkoutState(),
    local,
    now: options.now ?? Date.now,
  });
  let auth: Promise<AuthClient | null> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const trigger = (fresh = false) => {
    if (!enabled()) return;
    if (fresh) auth = null;
    auth ??= load().then(
      (a) => a,
      () => null,
    );
    clearTimeout(timer);
    void run();
  };
  const run = async () => {
    try {
      const client = await auth;
      const userId = client?.user()?.id;
      const token = userId ? await client?.token() : null;
      if (!userId || !token) return;
      const before = JSON.stringify(await raw.listWorkouts());
      const ok = await sync.sync(
        userId,
        httpWorkoutServer(token, options.fetcher),
      );
      if (JSON.stringify(await raw.listWorkouts()) !== before)
        options.onApplied();
      if (!ok) timer = setTimeout(() => trigger(), sync.retryInMs);
    } catch {
      timer = setTimeout(() => trigger(), sync.retryInMs);
    }
  };
  const regain = () => {
    if (document.visibilityState === "visible") trigger();
  };
  document.addEventListener("visibilitychange", regain);
  window.addEventListener("focus", regain);
  window.addEventListener("online", regain);

  const store: LibraryStore = {
    ...raw,
    async putWorkout(workout) {
      await raw.putWorkout(workout);
      sync.saved(workout);
      trigger();
    },
    async deleteWorkout(id) {
      await raw.deleteWorkout(id);
      sync.deleted(id);
      trigger();
    },
  };
  trigger();
  return { store, trigger };
}
