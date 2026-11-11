import type { ConnectedDevices, DeviceKind } from "./connectedDevices.js";
import type { Device } from "./device.js";
import type {
  BluetoothPort,
  DeviceMemory,
  DeviceSearch,
} from "./deviceSearch.js";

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

/** The name and message of a thrown value, for the log. */
const describeError = (error: unknown) =>
  error instanceof Error
    ? { name: error.name, message: error.message }
    : { name: "Error", message: String(error) };

/**
 * The Bluetooth port, with every call logged with its duration. A failed call
 * logs the real error and rethrows the same one. Optional capabilities are
 * offered only when the wrapped port has them.
 */
export function loggedBluetooth(
  port: BluetoothPort,
  log: BluetoothLog,
  now: () => number,
): BluetoothPort {
  const timed = async <T>(
    event: string,
    detail: Record<string, unknown>,
    call: () => Promise<T>,
    outcome: (result: T) => Record<string, unknown> = () => ({}),
  ): Promise<T> => {
    const started = now();
    try {
      const result = await call();
      log.record("port", event, {
        ...detail,
        ok: true,
        ms: now() - started,
        ...outcome(result),
      });
      return result;
    } catch (error) {
      log.record("port", event, {
        ...detail,
        ok: false,
        ms: now() - started,
        error: describeError(error),
      });
      throw error;
    }
  };
  const { revoke, onAdvertising } = port;
  return {
    permitted: () =>
      timed(
        "permitted",
        {},
        () => port.permitted(),
        (devices) => ({ devices }),
      ),
    pair: (kind) => port.pair(kind),
    connectTurbo: (id) =>
      timed("connectTurbo", { id }, () => port.connectTurbo(id)),
    connectSensor: (kind, id) =>
      timed("connectSensor", { kind, id }, () => port.connectSensor(kind, id)),
    close: (id) => timed("close", { id }, () => port.close(id)),
    ...(revoke
      ? {
          revoke: (id: string) =>
            timed("revoke", { id }, () => revoke.call(port, id)),
        }
      : {}),
    ...(onAdvertising
      ? {
          onAdvertising: (listener: (id: string) => void) =>
            onAdvertising.call(port, (id) => {
              log.record("port", "advertisement", { id });
              listener(id);
            }),
        }
      : {}),
  };
}

/** The device memory, with remember, forget and clear logged. Reads are not. */
export function loggedMemory(
  memory: DeviceMemory,
  log: BluetoothLog,
): DeviceMemory {
  return {
    list: (kind) => memory.list(kind),
    remember(kind, device) {
      memory.remember(kind, device);
      log.record("memory", "remember", {
        kind,
        id: device.id,
        name: device.name,
      });
    },
    forget(kind, id) {
      memory.forget(kind, id);
      log.record("memory", "forget", { kind, id });
    },
    clear() {
      memory.clear();
      log.record("memory", "clear");
    },
  };
}

/**
 * Logs each change of a kind's state. A device that dropped without the Rider
 * asking is an unexpected disconnect. Returns an unsubscribe.
 */
export function logConnectedDevices(
  devices: ConnectedDevices,
  log: BluetoothLog,
): () => void {
  const kinds: DeviceKind[] = ["turbo", "strap", "meter"];
  const last = new Map<DeviceKind, string>(
    kinds.map((kind) => [kind, devices.state(kind)]),
  );
  const watching = new Map<DeviceKind, { device: Device; off: () => void }>();
  const check = () => {
    for (const kind of kinds) {
      const state = devices.state(kind);
      if (last.get(kind) === state) continue;
      const from = last.get(kind);
      last.set(kind, state);
      log.record("devices", "state", { kind, from, state });
      if (state === "dropped")
        log.record("devices", "disconnect", { kind, intentional: false });
    }
  };
  const watch = () => {
    for (const kind of kinds) {
      const device = devices[kind];
      const current = watching.get(kind);
      if (current?.device === device) continue;
      current?.off();
      watching.delete(kind);
      if (device)
        watching.set(kind, { device, off: device.onConnectionChange(check) });
    }
  };
  watch();
  const off = devices.subscribe(() => {
    watch();
    check();
  });
  return () => {
    off();
    for (const { off: stop } of watching.values()) stop();
    watching.clear();
  };
}

/** The search, with start, stop, each trigger and each disconnect the Rider asked for logged. */
export function loggedSearch(
  search: DeviceSearch,
  log: BluetoothLog,
): DeviceSearch {
  return {
    ...search,
    start() {
      log.record("search", "start");
      search.start();
    },
    stop() {
      log.record("search", "stop");
      search.stop();
    },
    search() {
      log.record("search", "trigger");
      search.search();
    },
    disconnect(kind) {
      log.record("devices", "disconnect", { kind, intentional: true });
      search.disconnect(kind);
    },
    async pair(kind) {
      log.record("pairing", "open", { kind });
      const result = await search.pair(kind);
      if (result.ok)
        log.record("pairing", "connected", { kind, id: result.id });
      else log.record("pairing", "failed", { kind, message: result.message });
      return result;
    },
  };
}
