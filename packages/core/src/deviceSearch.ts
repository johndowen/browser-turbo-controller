import type { ConnectedDevices, DeviceKind } from "./connectedDevices.js";
import type { Device, Turbo } from "./device.js";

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
  /** Forgets every Known device of every kind. */
  clear(): void;
}

/** What the browser lets the app reach. Every method may fail or be absent. */
export interface BluetoothPort {
  /** The devices the browser already permits this site to use. */
  permitted(): Promise<readonly { id: string; name: string }[]>;
  connectTurbo(id: string): Promise<Turbo>;
  /** Connects a heart-rate strap or power meter. */
  connectSensor(kind: "strap" | "meter", id: string): Promise<Device>;
  /** Optional: tells the listener when a device is seen advertising. Returns an unsubscribe. */
  onAdvertising?(listener: (id: string) => void): () => void;
}

export interface SearchTimer {
  now(): number;
  /** Calls the function repeatedly until the returned function is called. */
  every(ms: number, fn: () => void): () => void;
}

export interface DeviceSearch {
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
  /** Records a device the Rider paired by hand, or updates its name and last-used time. */
  remember(kind: DeviceKind, device: { id: string; name: string }): void;
  /**
   * Runs a pairing the Rider started by hand. It always wins: automatic
   * attempts pause until it finishes, and an automatic result that arrives
   * meanwhile is dropped, never closed.
   */
  manual<T>(pair: () => Promise<T>): Promise<T>;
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
}): DeviceSearch {
  const { memory, bluetooth, timer, devices } = ports;
  let busy = false;
  let manualPairs = 0;
  let stops: (() => void)[] = [];
  let permittedIds: ReadonlySet<string> | null = null;

  const known = (kind: DeviceKind): readonly KnownDevice[] => {
    try {
      return [...memory.list(kind)].sort((a, b) => b.lastUsed - a.lastUsed);
    } catch {
      return [];
    }
  };
  const remember = (kind: DeviceKind, device: { id: string; name: string }) => {
    try {
      memory.remember(kind, { ...device, lastUsed: timer.now() });
    } catch {
      // Storage is unavailable: the app works and remembers nothing.
    }
  };
  const standAside = (kind: DeviceKind) =>
    manualPairs > 0 || devices.state(kind) === "connected";

  const findKind = async (kind: DeviceKind, ids: ReadonlySet<string>) => {
    if (standAside(kind)) return;
    for (const candidate of known(kind)) {
      if (!ids.has(candidate.id)) continue;
      let device: Device;
      try {
        device =
          kind === "turbo"
            ? await bluetooth.connectTurbo(candidate.id)
            : await bluetooth.connectSensor(kind, candidate.id);
      } catch {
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
    let ids: ReadonlySet<string>;
    try {
      ids = new Set((await bluetooth.permitted()).map((p) => p.id));
    } catch (error) {
      permittedIds = null;
      throw error;
    }
    permittedIds = ids;
    const kinds = KINDS.filter(
      (kind) => !standAside(kind) && known(kind).length > 0,
    );
    for (const kind of kinds) {
      try {
        await findKind(kind, ids);
      } catch {
        // Skipped silently; the next trigger tries again.
      }
    }
  };

  const search = () => {
    if (stops.length === 0 || busy || manualPairs > 0) return;
    busy = true;
    void findAll()
      .catch(() => {})
      .finally(() => {
        busy = false;
      });
  };

  return {
    start() {
      if (stops.length > 0) return;
      stops = [timer.every(SEARCH_INTERVAL_MS, search)];
      try {
        const stopAdvertising = bluetooth.onAdvertising?.((id) => {
          if (KINDS.some((kind) => known(kind).some((k) => k.id === id)))
            search();
        });
        if (stopAdvertising) stops.push(stopAdvertising);
      } catch {
        // Advertisement watching is optional.
      }
      search();
    },
    search,
    needsFreshPair(kind) {
      const ids = permittedIds;
      return ids ? known(kind).filter((d) => !ids.has(d.id)) : [];
    },
    remember,
    async manual(pair) {
      manualPairs++;
      try {
        return await pair();
      } finally {
        manualPairs--;
        search();
      }
    },
    stop() {
      for (const stop of stops) stop();
      stops = [];
    },
  };
}
