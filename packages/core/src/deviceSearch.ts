import type { BluetoothLog } from "./bluetoothLog.js";
import type { ConnectedDevices, DeviceKind } from "./connectedDevices.js";
import type { Device, Turbo } from "./device.js";
import {
  logConnectedDevices,
  loggedBluetooth,
  loggedMemory,
} from "./deviceLogging.js";

/** A device the Rider has paired before, as the memory keeps it. */
export interface KnownDevice {
  readonly id: string;
  readonly name: string;
  /** Milliseconds since the epoch when the device was last paired or connected. */
  readonly lastUsed: number;
}

/** The Known devices per kind. Reads and writes may throw when storage is unavailable. */
export interface DeviceMemory {
  list(kind: DeviceKind): readonly KnownDevice[];
  remember(kind: DeviceKind, device: KnownDevice): void;
  /** Forgets one Known device. */
  forget(kind: DeviceKind, id: string): void;
  /** Forgets every Known device of every kind. */
  clear(): void;
}

/** How a pairing the Rider asked for ended. */
export type PairOutcome =
  | { ok: true; id: string; device: Device }
  | { ok: false; message: string };

/** Reports one step of a pairing (chooser, connect, services, control, cleanup, outcome) for the log. */
export type PairStep = (
  event: string,
  detail?: Record<string, unknown>,
) => void;

/** What the browser lets the app reach. Every method may fail or be absent. */
export interface BluetoothPort {
  /** The devices the browser already permits this site to use. */
  permitted(): Promise<readonly { id: string; name: string }[]>;
  /**
   * Opens the browser's chooser (the Rider must have clicked) for a kind and
   * connects what they choose. A failure comes back as the plain words to show
   * the Rider; it does not throw.
   */
  pair(kind: DeviceKind, step?: PairStep): Promise<PairOutcome>;
  connectTurbo(id: string): Promise<Turbo>;
  /** Connects a heart-rate strap or power meter. */
  connectSensor(kind: "strap" | "meter", id: string): Promise<Device>;
  /** Closes the connection to a device. */
  close(id: string): Promise<void>;
  /** Optional: asks the browser to revoke its permission for a device. */
  revoke?(id: string): Promise<void>;
  /** Optional: whether the computer's Bluetooth adapter is available, and when that changes. */
  adapter?: {
    available(): Promise<boolean>;
    /** Tells the listener each change of availability. Returns an unsubscribe. */
    onChange(listener: (available: boolean) => void): () => void;
  };
  /** Optional: tells the listener when a device is seen advertising. Returns an unsubscribe. */
  onAdvertising?(listener: (id: string) => void): () => void;
}

export interface SearchTimer {
  now(): number;
  /** Calls the function repeatedly until the returned function is called. */
  every(ms: number, fn: () => void): () => void;
}

/** What helps the Rider when a kind's device is not found yet. */
export interface SearchHelp {
  /** How to wake the device: shown as soon as the search for it starts. */
  readonly hint: string;
  /** Asks whether it is on, in range and free of another app: shown after a quiet period. Null before then. */
  readonly nudge: string | null;
}

export interface DeviceSearch {
  /**
   * Help while a kind's known device is being looked for; null when it is
   * connected, paused, in need of a fresh pair or not set up. The nudge
   * appears once the device has gone unseen for NUDGE_AFTER_MS.
   */
  help(kind: DeviceKind): SearchHelp | null;
  /**
   * True while the computer's Bluetooth adapter is not responding: either the
   * port reports it unavailable, or a connection failed in a way that points at
   * the adapter. The search is paused meanwhile and resumes by itself when
   * the adapter reports it is back.
   */
  adapterUnavailable(): boolean;
  /** Called after the adapter's state changes. Returns an unsubscribe. */
  subscribeAdapter(listener: () => void): () => void;
  /** Starts looking now and keeps looking while the app is open. */
  start(): void;
  /** Looks once more, e.g. when the page becomes visible or focused. */
  search(): void;
  /**
   * The Known devices of a kind the browser no longer permits, as of the last
   * search: the Rider needs to pair them afresh. Empty when the browser could
   * not list its devices, since nothing is then known to be missing.
   */
  needsFreshPair(kind: DeviceKind): readonly KnownDevice[];
  /** Known devices of a kind the Rider disconnected: not reconnected automatically until asked. */
  paused(kind: DeviceKind): readonly KnownDevice[];
  /**
   * Forgets one Known device: removes it from the memory, closes it if it is
   * connected and revokes the browser's permission where supported.
   */
  forget(kind: DeviceKind, id: string): void;
  /**
   * Disconnects every connected device, forgets every Known device and clears
   * what the search remembers of connected and paused ones. Searching carries
   * on with nothing to look for until the Rider pairs again.
   */
  forgetAll(): void;
  /** Closes the connected device of a kind but keeps it known, pausing its automatic reconnection. */
  disconnect(kind: DeviceKind): void;
  /** The Rider asks for a kind's paused devices again: lifts the pause and looks now. */
  reconnect(kind: DeviceKind): void;
  /**
   * Pairs a kind by hand: the Rider chooses a device in the browser's chooser,
   * and it is handed to its owner and remembered just as an automatically found
   * one is. It always wins: automatic attempts pause until it finishes, and an
   * automatic result that arrives meanwhile is dropped, never closed.
   */
  pair(kind: DeviceKind): Promise<PairOutcome>;
  stop(): void;
}

/** How many times a connection that dropped before its services were read is retried. */
export const CONNECT_RETRIES = 3;
export const CONNECT_RETRY_DELAY_MS = 500;

/** True for the error a connection gives when it drops between connecting and reading services. */
export const isDroppedConnection = (error: unknown): boolean =>
  error instanceof Error && /GATT Server is disconnected/i.test(error.message);

/**
 * Runs a connect, retrying only a connection that dropped before its services
 * were read: up to three times, half a second apart. Any other error fails at once.
 */
export async function connectWithRetry<T>(
  connect: () => Promise<T>,
  wait: (ms: number) => Promise<void>,
): Promise<T> {
  for (let retry = 0; ; retry++) {
    try {
      return await connect();
    } catch (error) {
      if (retry >= CONNECT_RETRIES || !isDroppedConnection(error)) throw error;
      await wait(CONNECT_RETRY_DELAY_MS);
    }
  }
}

/** True for a failure that points at the computer's Bluetooth adapter rather than at a device. */
export const isAdapterFailure = (error: unknown): boolean =>
  /adapter (is )?(not available|unavailable|off)|Bluetooth (is )?(turned off|unavailable)|Connection attempt failed/i.test(
    error instanceof Error ? error.message : String(error),
  );

/** How to wake each kind of device so that it can be found. */
export const WAKE_HINTS: Record<DeviceKind, string> = {
  turbo: "Spin the pedals to wake the Turbo.",
  strap: "Put the heart-rate strap on to wake it.",
  meter: "Spin the cranks to wake the power meter.",
};
export const STILL_NOT_FOUND_NUDGE =
  "Still not found. Is it on, in range and not connected to another app?";
/** How long a device goes unseen before the nudge appears. */
export const NUDGE_AFTER_MS = 15_000;

const KINDS: readonly DeviceKind[] = ["turbo", "strap", "meter"];

/** How often the search repeats. */
export const SEARCH_INTERVAL_MS = 15_000;

/**
 * Connects the Known devices by itself and hands them to the session owner.
 * It never reports errors: a device that is absent or unreachable is skipped
 * and the search carries on at the next trigger.
 */
export function deviceSearch(ports: {
  memory: DeviceMemory;
  bluetooth: BluetoothPort;
  timer: SearchTimer;
  devices: ConnectedDevices;
  /** Records everything the search does with Bluetooth. Null or absent records nothing. */
  log?: BluetoothLog | null | undefined;
}): DeviceSearch {
  const { timer, devices, log } = ports;
  const memory = log ? loggedMemory(ports.memory, log) : ports.memory;
  const bluetooth = log
    ? loggedBluetooth(ports.bluetooth, log, () => timer.now())
    : ports.bluetooth;
  let stopLoggingDevices: (() => void) | null = null;
  let busy = false;
  let manualPairs = 0;
  let stops: (() => void)[] = [];
  const connectedIds: Partial<Record<DeviceKind, string>> = {};
  const pausedIds = new Set<string>();
  let adapterReported = true;
  let adapterFailed = false;
  const adapterListeners = new Set<() => void>();
  const adapterDown = () => !adapterReported || adapterFailed;
  const notifyAdapter = () => {
    for (const listener of [...adapterListeners]) listener();
  };
  const setAdapter = (available: boolean) => {
    const before = adapterDown();
    const wasUp = adapterReported;
    adapterReported = available;
    // A failure blamed on the adapter is lifted when the adapter comes back.
    if (available && !wasUp) adapterFailed = false;
    if (before !== adapterDown()) {
      log?.record("adapter", "unavailable", { unavailable: adapterDown() });
      notifyAdapter();
      if (!adapterDown()) search();
    }
  };
  const blameAdapter = () => {
    if (adapterDown()) return;
    adapterFailed = true;
    log?.record("adapter", "unavailable", { unavailable: true });
    notifyAdapter();
  };
  let permittedIds: ReadonlySet<string> | null = null;
  /** When the search for a kind's device started, or the device was last seen. */
  const quietSince: Partial<Record<DeviceKind, number>> = {};

  const known = (kind: DeviceKind): readonly KnownDevice[] => {
    try {
      return [...memory.list(kind)].sort((a, b) => b.lastUsed - a.lastUsed);
    } catch {
      return [];
    }
  };
  const remember = (kind: DeviceKind, device: { id: string; name: string }) => {
    // Pairing a device by hand is the Rider asking for it.
    pausedIds.delete(device.id);
    connectedIds[kind] = device.id;
    try {
      memory.remember(kind, { ...device, lastUsed: timer.now() });
    } catch {
      // Storage is unavailable: the app works and remembers nothing.
    }
  };
  /** Hands back the connected device of a kind and closes its connection. */
  const release = (kind: DeviceKind) => {
    const id = connectedIds[kind];
    delete connectedIds[kind];
    devices.unpair(kind);
    if (id !== undefined) void bluetooth.close(id).catch(() => {});
  };
  const isLooking = (kind: DeviceKind) =>
    !adapterDown() &&
    devices.state(kind) !== "connected" &&
    known(kind).some(
      (d) => !pausedIds.has(d.id) && !(permittedIds && !permittedIds.has(d.id)),
    );
  const standAside = (kind: DeviceKind) =>
    manualPairs > 0 || devices.state(kind) === "connected";

  const findKind = async (kind: DeviceKind, ids: ReadonlySet<string>) => {
    if (standAside(kind)) return;
    for (const candidate of known(kind)) {
      if (!ids.has(candidate.id) || pausedIds.has(candidate.id)) continue;
      let device: Device;
      try {
        device =
          kind === "turbo"
            ? await bluetooth.connectTurbo(candidate.id)
            : await bluetooth.connectSensor(kind, candidate.id);
      } catch (error) {
        if (isAdapterFailure(error)) {
          blameAdapter();
          return;
        }
        continue;
      }
      // A manual pair or a device of this kind connected meanwhile wins. The
      // late result is dropped, not closed: two connections to one device
      // share the underlying one.
      if (standAside(kind)) return;
      if (kind === "turbo") devices.pairTurbo(device as Turbo);
      else devices.pairSensor(kind, device);
      remember(kind, { id: candidate.id, name: device.name });
      return;
    }
  };

  /** One attempt at a time across all kinds; a kind that fails never blocks the next. */
  const findAll = async () => {
    if (KINDS.every((kind) => known(kind).length === 0)) return;
    if (adapterDown()) return;
    permittedIds = null; // stays unknown if listing fails
    const ids = new Set((await bluetooth.permitted()).map((p) => p.id));
    permittedIds = ids;
    const kinds = KINDS.filter(
      (kind) => !standAside(kind) && known(kind).length > 0,
    );
    for (const kind of kinds) {
      if (adapterDown()) return;
      try {
        await findKind(kind, ids);
      } catch {
        // Skipped silently; the next trigger tries again.
      }
    }
  };

  /** While paused, asks the port again, for browsers that give no change event. */
  const probeAdapter = () => {
    const adapter = bluetooth.adapter;
    if (!adapter) return;
    void adapter
      .available()
      .then(setAdapter)
      .catch(() => {});
  };

  const search = () => {
    if (stops.length === 0 || busy || manualPairs > 0) return;
    if (adapterDown()) {
      probeAdapter();
      return;
    }
    busy = true;
    void findAll()
      .catch(() => {})
      .finally(() => {
        busy = false;
      });
  };

  return {
    start() {
      log?.record("search", "start");
      if (stops.length > 0) return;
      if (log && !stopLoggingDevices)
        stopLoggingDevices = logConnectedDevices(devices, log);
      stops = [timer.every(SEARCH_INTERVAL_MS, search)];
      try {
        const adapter = bluetooth.adapter;
        if (adapter) {
          stops.push(adapter.onChange(setAdapter));
          void adapter
            .available()
            .then(setAdapter)
            .catch(() => {});
        }
      } catch {
        // Adapter watching is optional.
      }
      for (const kind of KINDS) quietSince[kind] = timer.now();
      try {
        const stopAdvertising = bluetooth.onAdvertising?.((id) => {
          const seenKinds = KINDS.filter((kind) =>
            known(kind).some((k) => k.id === id),
          );
          for (const kind of seenKinds) quietSince[kind] = timer.now();
          if (seenKinds.length > 0) search();
        });
        if (stopAdvertising) stops.push(stopAdvertising);
      } catch {
        // Advertisement watching is optional.
      }
      search();
    },
    search() {
      log?.record("search", "trigger");
      search();
    },
    help(kind) {
      if (!isLooking(kind)) {
        delete quietSince[kind];
        return null;
      }
      const since = quietSince[kind] ?? timer.now();
      quietSince[kind] = since;
      return {
        hint: WAKE_HINTS[kind],
        nudge:
          timer.now() - since >= NUDGE_AFTER_MS ? STILL_NOT_FOUND_NUDGE : null,
      };
    },
    adapterUnavailable: adapterDown,
    subscribeAdapter(listener) {
      adapterListeners.add(listener);
      return () => adapterListeners.delete(listener);
    },
    paused: (kind) => known(kind).filter((d) => pausedIds.has(d.id)),
    forget(kind, id) {
      pausedIds.delete(id);
      try {
        memory.forget(kind, id);
      } catch {
        // Storage is unavailable: there is nothing to remove.
      }
      if (connectedIds[kind] === id) release(kind);
      void bluetooth.revoke?.(id).catch(() => {});
    },
    forgetAll() {
      for (const kind of KINDS) {
        release(kind);
        delete quietSince[kind];
      }
      pausedIds.clear();
      permittedIds = null;
      try {
        memory.clear();
      } catch {
        // Storage is unavailable: there is nothing to remove.
      }
    },
    disconnect(kind) {
      log?.record("devices", "disconnect", { kind, intentional: true });
      const id = connectedIds[kind];
      if (id !== undefined) pausedIds.add(id);
      release(kind);
    },
    reconnect(kind) {
      for (const device of known(kind)) pausedIds.delete(device.id);
      quietSince[kind] = timer.now();
      search();
    },
    needsFreshPair(kind) {
      const ids = permittedIds;
      return ids
        ? known(kind).filter(
            (d) => !ids.has(d.id) && connectedIds[kind] !== d.id,
          )
        : [];
    },
    async pair(kind) {
      log?.record("pairing", "open", { kind });
      manualPairs++;
      try {
        const result = await bluetooth.pair(
          kind,
          log
            ? (event, detail) =>
                log.record("pairing", event, { kind, ...detail })
            : undefined,
        );
        if (!result.ok) {
          log?.record("pairing", "failed", { kind, message: result.message });
          if (isAdapterFailure(result.message)) blameAdapter();
          return result;
        }
        if (kind === "turbo") devices.pairTurbo(result.device as Turbo);
        else devices.pairSensor(kind, result.device);
        remember(kind, { id: result.id, name: result.device.name });
        log?.record("pairing", "connected", { kind, id: result.id });
        return result;
      } finally {
        manualPairs--;
        search();
      }
    },
    stop() {
      log?.record("search", "stop");
      for (const stop of stops) stop();
      stops = [];
      stopLoggingDevices?.();
      stopLoggingDevices = null;
    },
  };
}
