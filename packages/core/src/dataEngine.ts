import { backoffMs } from "./backoff.js";

export interface Kind<T> {
  readonly name: string;
  readonly keyOf: (record: T) => string;
  readonly merge?: (device: T, server: T) => T;
}
export interface ServerAdapter<T> {
  pull(kind: string): Promise<readonly T[]>;
  push(
    kind: string,
    records: readonly T[],
    // biome-ignore lint/suspicious/noConfusingVoidType: existing adapters return void
  ): Promise<void | { readonly refused: readonly string[] }>;
  pullChanges?(kind: string): Promise<ServerChanges<T>>;
  delete?(kind: string, id: string): Promise<void>;
  signedIn?(): Promise<boolean>;
}
export interface ServerChanges<T> {
  readonly records: readonly T[];
  readonly deleted: readonly string[];
  readonly full: boolean;
  commit?(): Promise<void>;
}
export class ServerRefusedError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}
export class ServerNotFoundError extends Error {}
export type SyncStatus =
  | { readonly state: "idle" | "syncing" | "signedOut" }
  | { readonly state: "waiting"; readonly nextTryAt: number }
  | { readonly state: "failed"; readonly reason: string };
export interface EngineOptions {
  readonly clock?: () => number;
  readonly scheduler?: (ms: number, run: () => void) => void;
}
export interface OutboxDelete {
  readonly id: string;
  readonly failures: number;
  readonly lastTriedAt: number;
}
export interface OutboxStore {
  load(key: string): Promise<readonly OutboxDelete[]>;
  save(key: string, entries: readonly OutboxDelete[]): Promise<void>;
}
export interface DeviceStore<T> {
  load(kind: string): Promise<readonly T[]>;
  save(kind: string, records: readonly T[]): Promise<void>;
  readonly outbox: OutboxStore;
  readonly confirmed?: ConfirmedStore;
}
export interface ConfirmedStore {
  load(kind: string): Promise<Readonly<Record<string, string>>>;
  save(kind: string, snapshot: Readonly<Record<string, string>>): Promise<void>;
}
export interface SyncStepTiming {
  readonly step: "outbox" | "pull" | "push";
  readonly outcome: "ok" | "failed";
  readonly durationMs: number;
}
export interface DataEngine<T> {
  status(): SyncStatus;
  lastSyncTiming(): readonly SyncStepTiming[];
  save(record: T): Promise<void>;
  list(): Promise<readonly T[]>;
  open(id: string): Promise<T | undefined>;
  sync(): Promise<void>;
  delete(id: string): Promise<void>;
  isConfirmed(id: string): Promise<boolean>;
}

export const memoryDeviceStore = <T>(
  initial: Readonly<Record<string, readonly T[]>> = {},
): DeviceStore<T> => {
  const held = new Map<string, readonly T[]>(Object.entries(initial));
  const waiting = new Map<string, readonly OutboxDelete[]>();
  const confirmedByKind = new Map<string, Readonly<Record<string, string>>>();
  return {
    confirmed: {
      load: async (kind) => confirmedByKind.get(kind) ?? {},
      save: async (kind, snapshot) => {
        confirmedByKind.set(kind, snapshot);
      },
    },
    load: async (kind) => held.get(kind) ?? [],
    save: async (kind, records) => {
      held.set(kind, records);
    },
    outbox: {
      load: async (key) => waiting.get(key) ?? [],
      save: async (key, entries) => {
        waiting.set(key, entries);
      },
    },
  };
};

export const createDataEngine = <T>(
  kind: Kind<T>,
  store: DeviceStore<T>,
  server?: ServerAdapter<T>,
  options: EngineOptions = {},
): DataEngine<T> => {
  const list = () => store.load(kind.name);
  const outboxKey = `${kind.name}.outbox`;
  const outbox = () => store.outbox.load(outboxKey);
  const now = () => options.clock?.() ?? 0;
  let outboxWait: number | undefined;
  const flush = async (): Promise<void> => {
    if (!server?.delete) return;
    const waiting = [...(await outbox())];
    let failure: { readonly error: unknown } | undefined;
    const rest: OutboxDelete[] = [];
    for (const entry of waiting) {
      try {
        await server.delete(kind.name, entry.id);
      } catch (e) {
        if (e instanceof ServerNotFoundError) continue;
        const failures = entry.failures + 1;
        rest.push({ id: entry.id, failures, lastTriedAt: now() });
        failure = { error: e };
        outboxWait = backoffMs(failures);
        options.scheduler?.(outboxWait, () => {
          flush().catch(() => undefined);
        });
      }
    }
    await store.outbox.save(outboxKey, rest);
    if (failure) throw failure.error;
  };
  let timing: SyncStepTiming[] = [];
  const timed = async <R>(
    step: SyncStepTiming["step"],
    run: () => Promise<R>,
  ): Promise<R> => {
    const began = now();
    try {
      const result = await run();
      timing.push({ step, outcome: "ok", durationMs: now() - began });
      return result;
    } catch (e) {
      timing.push({ step, outcome: "failed", durationMs: now() - began });
      throw e;
    }
  };
  const confirmed = new Map<string, string>();
  let restored = false;
  const restore = async (): Promise<void> => {
    if (restored) return;
    restored = true;
    if (!store.confirmed) return;
    const held = await store.confirmed.load(kind.name);
    for (const [id, json] of Object.entries(held))
      if (!confirmed.has(id)) confirmed.set(id, json);
  };
  const persist = async (): Promise<void> => {
    await store.confirmed?.save(kind.name, Object.fromEntries(confirmed));
  };
  let deletedDuringSync = new Set<string>();
  let current: SyncStatus = { state: "idle" };
  let syncFailures = 0;
  const attempt = async (): Promise<void> => {
    if (!server) return;
    timing = [];
    await restore();
    deletedDuringSync = new Set();
    await timed("outbox", flush);
    const pullChanges = server.pullChanges?.bind(server);
    const delta = pullChanges
      ? await timed("pull", () => pullChanges(kind.name))
      : undefined;
    const remote = delta
      ? delta.records
      : await timed("pull", () => server.pull(kind.name));
    const partial = delta !== undefined && !delta.full;
    const gone = new Set(delta?.deleted ?? []);
    const onServer = new Set(remote.map(kind.keyOf));
    const merged = new Map<string, T>();
    for (const r of await list()) {
      const id = kind.keyOf(r);
      if (gone.has(id)) {
        confirmed.delete(id);
        continue;
      }
      if (confirmed.has(id) && !onServer.has(id) && !partial) {
        confirmed.delete(id);
        continue;
      }
      merged.set(id, r);
    }
    for (const r of remote) {
      const id = kind.keyOf(r);
      if (deletedDuringSync.has(id)) continue;
      const mine = merged.get(id);
      if (mine === undefined) {
        merged.set(id, r);
        continue;
      }
      if (kind.merge) {
        merged.set(id, kind.merge(mine, r));
        continue;
      }
      const deviceChangeUnconfirmed =
        confirmed.get(id) !== JSON.stringify(mine);
      merged.set(id, deviceChangeUnconfirmed ? mine : r);
    }
    const all = [...merged.values()];
    await store.save(kind.name, all);
    await persist();
    await delta?.commit?.();
    const unconfirmed = all.filter(
      (r) => confirmed.get(kind.keyOf(r)) !== JSON.stringify(r),
    );
    const pushed = await timed("push", () =>
      server.push(kind.name, unconfirmed),
    );
    const refused = new Set(pushed ? pushed.refused : []);
    for (const r of all)
      if (!refused.has(kind.keyOf(r)))
        confirmed.set(kind.keyOf(r), JSON.stringify(r));
    await persist();
  };
  const run = async (): Promise<void> => {
    if (!server) return;
    current = { state: "syncing" };
    outboxWait = undefined;
    try {
      if (server.signedIn && !(await server.signedIn())) {
        current = { state: "signedOut" };
        return;
      }
      await attempt();
      syncFailures = 0;
      current = { state: "idle" };
    } catch (e) {
      if (e instanceof ServerRefusedError) {
        current = { state: "failed", reason: e.reason };
      } else {
        syncFailures += 1;
        const wait = outboxWait ?? backoffMs(syncFailures);
        current = { state: "waiting", nextTryAt: now() + wait };
        if (outboxWait === undefined)
          options.scheduler?.(wait, () => {
            run().catch(() => undefined);
          });
      }
      throw e;
    }
  };
  return {
    list,
    status: () => current,
    lastSyncTiming: () => [...timing],
    async save(record) {
      const id = kind.keyOf(record);
      const kept = (await list()).filter((r) => kind.keyOf(r) !== id);
      await store.save(kind.name, [...kept, record]);
    },
    async delete(id) {
      const kept = (await list()).filter((r) => kind.keyOf(r) !== id);
      await store.save(kind.name, kept);
      deletedDuringSync.add(id);
      await restore();
      confirmed.delete(id);
      await persist();
      if (!server?.delete) return;
      await store.outbox.save(outboxKey, [
        ...(await outbox()),
        { id, failures: 0, lastTriedAt: now() },
      ]);
      await flush().catch(() => undefined);
    },
    sync: run,
    async isConfirmed(id) {
      await restore();
      const r = (await list()).find((x) => kind.keyOf(x) === id);
      return r !== undefined && confirmed.get(id) === JSON.stringify(r);
    },
    async open(id) {
      return (await list()).find((r) => kind.keyOf(r) === id);
    },
  };
};
