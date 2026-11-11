/** One thing the app did with Bluetooth. */
export interface BluetoothLogEntry {
  /** Milliseconds since the epoch. */
  readonly at: number;
  /** Which part of the app: port, memory, devices, search, adapter, pairing. */
  readonly source: string;
  readonly event: string;
  readonly detail?: unknown;
}

/** The slice of browser storage the log needs. Both calls may throw. */
export interface LogStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface BluetoothLog {
  record(source: string, event: string, detail?: unknown): void;
  /** Oldest first. */
  entries(): readonly BluetoothLogEntry[];
  clear(): void;
  /** Called after every added entry and after a clear. Returns an unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** A header line, then one JSON object per entry, oldest first. */
  exportText(): string;
}

/** The newest entries kept. */
export const LOG_CAPACITY = 1000;

const isEntry = (value: unknown): value is BluetoothLogEntry =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as BluetoothLogEntry).at === "number" &&
  typeof (value as BluetoothLogEntry).source === "string" &&
  typeof (value as BluetoothLogEntry).event === "string";

/**
 * The record of what the app does with Bluetooth, kept in memory and in the
 * given storage so it survives a reload. Storage that is unavailable or full
 * never breaks it.
 */
export function bluetoothLog(options: {
  now: () => number;
  storage: LogStorage;
  /** Name in the export header and key in storage. */
  name?: string;
  /** What the export header says about the page: origin, browser, secure context. */
  context?: () => unknown;
  /** Called with every added entry. */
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
    } catch {
      // Storage is unavailable or full: the log carries on in memory.
    }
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
      } catch {
        // The echo is a convenience.
      }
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
