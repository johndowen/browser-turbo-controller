import { backoffMs, MAX_FUTURE_MS } from "./settingsSync.js";

export interface SyncedWorkout {
  readonly id: string;
  readonly name: string;
  readonly text: string;
}
export type WorkoutChange<T extends SyncedWorkout = SyncedWorkout> = T & {
  readonly deleted: boolean;
  readonly at: number;
};
export type RemoteWorkout<T extends SyncedWorkout = SyncedWorkout> =
  WorkoutChange<T>;
export interface WorkoutServer<T extends SyncedWorkout = SyncedWorkout> {
  push(change: WorkoutChange<T>): Promise<"accepted" | "rejected">;
  pull(): Promise<readonly RemoteWorkout<T>[]>;
}
export interface WorkoutSyncState<T extends SyncedWorkout = SyncedWorkout> {
  readonly stamps: Readonly<Record<string, number>>;
  readonly outbox: readonly WorkoutChange<T>[];
  readonly merged: string | null;
}
export interface WorkoutSyncStateStore<
  T extends SyncedWorkout = SyncedWorkout,
> {
  load(): WorkoutSyncState<T>;
  save(state: WorkoutSyncState<T>): void;
}
export interface LocalWorkouts<T extends SyncedWorkout = SyncedWorkout> {
  list(): Promise<readonly T[]>;
  put(workout: T): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface SyncedPlan extends SyncedWorkout {
  readonly load: number | null;
}
export const asSyncedPlan = (p: {
  date: string;
  name: string;
  text: string;
  load: number | null;
}): SyncedPlan => ({ id: p.date, name: p.name, text: p.text, load: p.load });

export const emptyWorkoutSyncState: WorkoutSyncState<never> = {
  stamps: {},
  outbox: [],
  merged: null,
};

export const memoryWorkoutSyncState = <
  T extends SyncedWorkout = SyncedWorkout,
>(): WorkoutSyncStateStore<T> => {
  let state: WorkoutSyncState<T> = emptyWorkoutSyncState;
  return {
    load: () => state,
    save: (s) => {
      state = s;
    },
  };
};

export interface RecordShape<T extends SyncedWorkout> {
  plain(change: WorkoutChange<T>): T;
  tombstone(id: string, at: number): WorkoutChange<T>;
}
export const workoutShape: RecordShape<SyncedWorkout> = {
  plain: (c) => ({ id: c.id, name: c.name, text: c.text }),
  tombstone: (id, at) => ({ id, name: "", text: "", deleted: true, at }),
};
export const planShape: RecordShape<SyncedPlan> = {
  plain: (c) => ({ id: c.id, name: c.name, text: c.text, load: c.load }),
  tombstone: (id, at) => ({
    id,
    name: "",
    text: "",
    load: null,
    deleted: true,
    at,
  }),
};

export class WorkoutSync<T extends SyncedWorkout = SyncedWorkout> {
  private running: Promise<boolean> | null = null;
  private failures = 0;

  constructor(
    private readonly deps: {
      readonly state: WorkoutSyncStateStore<T>;
      readonly local: LocalWorkouts<T>;
      readonly now: () => number;
      readonly shape: RecordShape<T>;
    },
  ) {}

  get pending(): number {
    return this.deps.state.load().outbox.length;
  }

  get retryInMs(): number {
    return backoffMs(this.failures);
  }

  saved(workout: T): void {
    this.record({ ...workout, deleted: false, at: this.deps.now() });
  }

  deleted(id: string): void {
    this.record(this.deps.shape.tombstone(id, this.deps.now()));
  }

  private record(change: WorkoutChange<T>): void {
    const state = this.deps.state.load();
    this.deps.state.save({
      ...state,
      stamps: { ...state.stamps, [change.id]: change.at },
      outbox: [...state.outbox.filter((c) => c.id !== change.id), change],
    });
  }

  sync(userId: string, server: WorkoutServer<T>): Promise<boolean> {
    this.running ??= this.run(userId, server)
      .then(
        (ok) => ok,
        () => false,
      )
      .then((ok) => {
        this.failures = ok ? 0 : this.failures + 1;
        this.running = null;
        return ok;
      });
    return this.running;
  }

  private async run(
    userId: string,
    server: WorkoutServer<T>,
  ): Promise<boolean> {
    await this.merge(userId, await server.pull());
    return this.flush(server);
  }

  private async merge(
    userId: string,
    remote: readonly RemoteWorkout<T>[],
  ): Promise<void> {
    const state = this.deps.state.load();
    const first = state.merged !== userId;
    const have = new Map(
      (first ? await this.deps.local.list() : []).map((w) => [w.id, w]),
    );
    const stamps = { ...state.stamps };
    let outbox = [...state.outbox];
    const seen = new Set<string>();
    const apply: Array<() => Promise<void>> = [];
    for (const theirs of remote) {
      seen.add(theirs.id);
      const stamp = stamps[theirs.id];
      if (theirs.at <= (stamp ?? 0) && stamp !== undefined) continue;
      if (first && theirs.deleted && stamp === undefined && have.has(theirs.id))
        continue;
      stamps[theirs.id] = theirs.at;
      outbox = outbox.filter((c) => c.id !== theirs.id);
      apply.push(() =>
        theirs.deleted
          ? this.deps.local.remove(theirs.id)
          : this.deps.local.put(this.deps.shape.plain(theirs)),
      );
    }
    for (const [id, workout] of have) {
      const kept = !seen.has(id) || stamps[id] === undefined;
      if (!kept || outbox.some((c) => c.id === id)) continue;
      const at = this.deps.now();
      stamps[id] = at;
      outbox.push({ ...workout, deleted: false, at });
    }
    for (const run of apply) await run();
    this.deps.state.save({ stamps, outbox, merged: userId });
  }

  private async flush(server: WorkoutServer<T>): Promise<boolean> {
    for (;;) {
      const [next] = this.deps.state.load().outbox;
      if (!next) return true;
      await server.push(next);
      const state = this.deps.state.load();
      this.deps.state.save({
        ...state,
        outbox: state.outbox.filter(
          (c) => c.id !== next.id || c.at !== next.at,
        ),
      });
    }
  }
}

export function fakeWorkoutServer<T extends SyncedWorkout = SyncedWorkout>(
  now: () => number,
): WorkoutServer<T> & {
  readonly rows: Record<string, RemoteWorkout<T>>;
  down: boolean;
  readonly log: WorkoutChange<T>[];
} {
  const rows: Record<string, RemoteWorkout<T>> = {};
  const log: WorkoutChange<T>[] = [];
  const server = {
    rows,
    log,
    down: false,
    async push(change: WorkoutChange<T>) {
      if (server.down) throw new Error("offline");
      if (change.at > now() + MAX_FUTURE_MS) return "rejected" as const;
      log.push(change);
      const have = rows[change.id];
      if (!have || change.at > have.at) rows[change.id] = { ...change };
      return "accepted" as const;
    },
    async pull() {
      if (server.down) throw new Error("offline");
      return Object.values(rows).map((r) => ({ ...r }));
    },
  };
  return server;
}
