import { backoffMs, MAX_FUTURE_MS } from "./settingsSync.js";

export interface SyncedWorkout {
  readonly id: string;
  readonly name: string;
  readonly text: string;
}
export interface WorkoutChange {
  readonly id: string;
  readonly deleted: boolean;
  readonly name: string;
  readonly text: string;
  readonly at: number;
}
export type RemoteWorkout = WorkoutChange;
export interface WorkoutServer {
  push(change: WorkoutChange): Promise<"accepted" | "rejected">;
  pull(): Promise<readonly RemoteWorkout[]>;
}
export interface WorkoutSyncState {
  readonly stamps: Readonly<Record<string, number>>;
  readonly outbox: readonly WorkoutChange[];
  readonly merged: string | null;
}
export interface WorkoutSyncStateStore {
  load(): WorkoutSyncState;
  save(state: WorkoutSyncState): void;
}
export interface LocalWorkouts {
  list(): Promise<readonly SyncedWorkout[]>;
  put(workout: SyncedWorkout): Promise<void>;
  remove(id: string): Promise<void>;
}

export const emptyWorkoutSyncState: WorkoutSyncState = {
  stamps: {},
  outbox: [],
  merged: null,
};

export const memoryWorkoutSyncState = (): WorkoutSyncStateStore => {
  let state = emptyWorkoutSyncState;
  return {
    load: () => state,
    save: (s) => {
      state = s;
    },
  };
};
export const MARKER_DAYS = 30;
export const MARKER_MS = MARKER_DAYS * 24 * 60 * 60 * 1000;

export class WorkoutSync {
  private running: Promise<boolean> | null = null;
  private failures = 0;

  constructor(
    private readonly deps: {
      readonly state: WorkoutSyncStateStore;
      readonly local: LocalWorkouts;
      readonly now: () => number;
    },
  ) {}

  get pending(): number {
    return this.deps.state.load().outbox.length;
  }

  get retryInMs(): number {
    return backoffMs(this.failures);
  }

  saved(workout: SyncedWorkout): void {
    this.record({
      id: workout.id,
      deleted: false,
      name: workout.name,
      text: workout.text,
      at: this.deps.now(),
    });
  }

  deleted(id: string): void {
    this.record({ id, deleted: true, name: "", text: "", at: this.deps.now() });
  }

  private record(change: WorkoutChange): void {
    const state = this.deps.state.load();
    this.deps.state.save({
      ...state,
      stamps: { ...state.stamps, [change.id]: change.at },
      outbox: [...state.outbox.filter((c) => c.id !== change.id), change],
    });
  }

  sync(userId: string, server: WorkoutServer): Promise<boolean> {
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

  private async run(userId: string, server: WorkoutServer): Promise<boolean> {
    await this.merge(userId, await server.pull());
    return this.flush(server);
  }

  private async merge(
    userId: string,
    remote: readonly RemoteWorkout[],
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
          : this.deps.local.put({
              id: theirs.id,
              name: theirs.name,
              text: theirs.text,
            }),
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

  private async flush(server: WorkoutServer): Promise<boolean> {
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

export function fakeWorkoutServer(now: () => number): WorkoutServer & {
  readonly rows: Record<string, RemoteWorkout>;
  down: boolean;
  readonly log: WorkoutChange[];
} {
  const rows: Record<string, RemoteWorkout> = {};
  const log: WorkoutChange[] = [];
  const server = {
    rows,
    log,
    down: false,
    async push(change: WorkoutChange) {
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
