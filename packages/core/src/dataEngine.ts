import { backoffMs } from "./backoff.js";

export interface Kind<T> {
  readonly name: string;
  readonly keyOf: (record: T) => string;
  readonly merge?: (device: T, server: T) => T;
}
export interface ServerAdapter<T> {
  pull(kind: string): Promise<readonly T[]>;
  push(kind: string, records: readonly T[]): Promise<void>;
  delete?(kind: string, id: string): Promise<void>;
}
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
}
export interface SyncStepTiming {
  readonly step: "outbox" | "pull" | "push";
  readonly outcome: "ok" | "failed";
  readonly durationMs: number;
}
export interface DataEngine<T> {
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
  return {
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
  const flush = async (): Promise<void> => {
    if (!server?.delete) return;
    const waiting = [...(await outbox())];
    let failure: { readonly error: unknown } | undefined;
    const rest: OutboxDelete[] = [];
    for (const entry of waiting) {
      try {
        await server.delete(kind.name, entry.id);
      } catch (e) {
        const failures = entry.failures + 1;
        rest.push({ id: entry.id, failures, lastTriedAt: now() });
        failure = { error: e };
        options.scheduler?.(backoffMs(failures), () => {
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
  return {
    list,
    lastSyncTiming: () => [...timing],
    async save(record) {
      const id = kind.keyOf(record);
      const kept = (await list()).filter((r) => kind.keyOf(r) !== id);
      await store.save(kind.name, [...kept, record]);
    },
    async delete(id) {
      const kept = (await list()).filter((r) => kind.keyOf(r) !== id);
      await store.save(kind.name, kept);
      confirmed.delete(id);
      if (!server?.delete) return;
      await store.outbox.save(outboxKey, [
        ...(await outbox()),
        { id, failures: 0, lastTriedAt: now() },
      ]);
      await flush().catch(() => undefined);
    },
    async sync() {
      if (!server) return;
      timing = [];
      await timed("outbox", flush);
      const remote = await timed("pull", () => server.pull(kind.name));
      const merged = new Map<string, T>();
      for (const r of await list()) merged.set(kind.keyOf(r), r);
      for (const r of remote) {
        const id = kind.keyOf(r);
        const mine = merged.get(id);
        merged.set(
          id,
          mine !== undefined && kind.merge ? kind.merge(mine, r) : r,
        );
      }
      const all = [...merged.values()];
      await store.save(kind.name, all);
      await timed("push", () => server.push(kind.name, all));
      for (const r of all) confirmed.set(kind.keyOf(r), JSON.stringify(r));
    },
    async isConfirmed(id) {
      const r = (await list()).find((x) => kind.keyOf(x) === id);
      return r !== undefined && confirmed.get(id) === JSON.stringify(r);
    },
    async open(id) {
      return (await list()).find((r) => kind.keyOf(r) === id);
    },
  };
};
