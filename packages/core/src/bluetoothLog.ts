export interface BluetoothLogEntry {
  readonly at: number;
  readonly source: string;
  readonly event: string;
  readonly detail?: unknown;
}

export interface LogStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface BluetoothLog {
  record(source: string, event: string, detail?: unknown): void;
  entries(): readonly BluetoothLogEntry[];
  clear(): void;
  subscribe(listener: () => void): () => void;
  exportText(): string;
}

export const LOG_CAPACITY = 1000;

const isEntry = (value: unknown): value is BluetoothLogEntry =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as BluetoothLogEntry).at === "number" &&
  typeof (value as BluetoothLogEntry).source === "string" &&
  typeof (value as BluetoothLogEntry).event === "string";

export function bluetoothLog(options: {
  now: () => number;
  storage: LogStorage;
  name?: string;
  context?: () => unknown;
  echo?: (entry: BluetoothLogEntry) => void;
}): BluetoothLog {
  const name = options.name ?? "bluetooth-log";
  const load = (): BluetoothLogEntry[] => {
    try {
      const parsed: unknown = JSON.parse(options.storage.getItem(name) ?? "[]");
      return Array.isArray(parsed)
        ? parsed.filter(isEntry).slice(-LOG_CAPACITY)
        : [];
    } catch {
      return [];
    }
  };
  let kept = load();
  const listeners = new Set<() => void>();
  const save = () => {
    try {
      options.storage.setItem(name, JSON.stringify(kept));
    } catch {}
  };
  const told = () => {
    for (const listener of [...listeners]) listener();
  };
  return {
    record(source, event, detail) {
      const entry: BluetoothLogEntry =
        detail === undefined
          ? { at: options.now(), source, event }
          : { at: options.now(), source, event, detail };
      kept = [...kept, entry].slice(-LOG_CAPACITY);
      save();
      try {
        options.echo?.(entry);
      } catch {}
      told();
    },
    entries: () => kept,
    clear() {
      kept = [];
      save();
      told();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    exportText() {
      const header = `${name} exported ${new Date(options.now()).toISOString()} ${kept.length} entries ${JSON.stringify(options.context?.() ?? {})}`;
      return [header, ...kept.map((e) => JSON.stringify(e))].join("\n");
    },
  };
}
