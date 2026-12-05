export interface Kind<T> {
  readonly name: string;
  readonly keyOf: (record: T) => string;
  readonly merge?: (device: T, server: T) => T;
}
export interface ServerAdapter<T> {
  pull(kind: string): Promise<readonly T[]>;
  push(kind: string, records: readonly T[]): Promise<void>;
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
): DataEngine<T> => {
  const list = () => store.load(kind.name);
  const confirmed = new Map<string, string>();
  return {
    list,
    async save(record) {
      const id = kind.keyOf(record);
      const kept = (await list()).filter((r) => kind.keyOf(r) !== id);
      await store.save(kind.name, [...kept, record]);
    },
    async sync() {
      if (!server) return;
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
