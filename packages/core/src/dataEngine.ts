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
export interface DeviceStore<T> {
  load(kind: string): Promise<readonly T[]>;
  save(kind: string, records: readonly T[]): Promise<void>;
}
export interface DataEngine<T> {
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
  return {
    load: async (kind) => held.get(kind) ?? [],
    save: async (kind, records) => {
      held.set(kind, records);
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
  const outboxStore = store as unknown as DeviceStore<OutboxDelete>;
  const outbox = () => outboxStore.load(outboxKey);
  const now = () => options.clock?.() ?? 0;
  // Send each waiting delete; a failure is counted, scheduled and thrown.
  const flush = async (): Promise<void> => {
    if (!server?.delete) return;
    const waiting = [...(await outbox())];
    let failed: Error | undefined;
    const rest: OutboxDelete[] = [];
    for (const entry of waiting) {
      try {
        await server.delete(kind.name, entry.id);
      } catch (e) {
        const failures = entry.failures + 1;
        rest.push({ id: entry.id, failures, lastTriedAt: now() });
        failed = e as Error;
        options.scheduler?.(backoffMs(failures), () => {
          flush().catch(() => undefined);
        });
      }
    }
    await outboxStore.save(outboxKey, rest);
    if (failed) throw failed;
  };
  const confirmed = new Map<string, string>();
  return {
    list,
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
      await outboxStore.save(outboxKey, [
        ...(await outbox()),
        { id, failures: 0, lastTriedAt: now() },
      ]);
      await flush().catch(() => undefined);
    },
    async sync() {
      if (!server) return;
      await flush();
      const remote = await server.pull(kind.name);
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
      await server.push(kind.name, all);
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
