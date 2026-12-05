export interface Kind<T> {
  readonly name: string;
  readonly keyOf: (record: T) => string;
}
export interface DeviceStore<T> {
  load(kind: string): Promise<readonly T[]>;
  save(kind: string, records: readonly T[]): Promise<void>;
}
export interface DataEngine<T> {
  save(record: T): Promise<void>;
  list(): Promise<readonly T[]>;
  open(id: string): Promise<T | undefined>;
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
): DataEngine<T> => {
  const list = () => store.load(kind.name);
  return {
    list,
    async save(record) {
      const id = kind.keyOf(record);
      const kept = (await list()).filter((r) => kind.keyOf(r) !== id);
      await store.save(kind.name, [...kept, record]);
    },
    async open(id) {
      return (await list()).find((r) => kind.keyOf(r) === id);
    },
  };
};
