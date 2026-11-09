import type { ConnectedDevices } from "./connectedDevices.js";
import type { Turbo } from "./device.js";

/** A device the Rider has paired before, as the memory keeps it. */
export interface KnownDevice {
  readonly id: string;
  readonly name: string;
  /** Milliseconds since the epoch when the device was last paired or connected. */
  readonly lastUsed: number;
}

/** The Known devices per kind. Reads and writes may throw when storage is unavailable. */
export interface DeviceMemory {
  list(kind: "turbo"): readonly KnownDevice[];
  remember(kind: "turbo", device: KnownDevice): void;
  /** Forgets every Known device of every kind. */
  clear(): void;
}

/** What the browser lets the app reach. Every method may fail or be absent. */
export interface BluetoothPort {
  /** The devices the browser already permits this site to use. */
  permitted(): Promise<readonly { id: string; name: string }[]>;
  connectTurbo(id: string): Promise<Turbo>;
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
  /** Records a device the Rider paired by hand. */
  remember(kind: "turbo", device: { id: string; name: string }): void;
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

/** How often the search repeats while no Turbo is connected. */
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

  const known = (): readonly KnownDevice[] => {
    try {
      return [...memory.list("turbo")].sort((a, b) => b.lastUsed - a.lastUsed);
    } catch {
      return [];
    }
  };
  const remember = (device: { id: string; name: string }) => {
    try {
      memory.remember("turbo", { ...device, lastUsed: timer.now() });
    } catch {
      // Storage is unavailable: the app works and remembers nothing.
    }
  };

  const findTurbo = async () => {
    if (manualPairs > 0 || devices.state("turbo") === "connected") return;
    const candidates = known();
    if (candidates.length === 0) return;
    const permitted = await bluetooth.permitted();
    const ids = new Set(permitted.map((p) => p.id));
    for (const candidate of candidates) {
      if (!ids.has(candidate.id)) continue;
      let turbo: Turbo;
      try {
        turbo = await bluetooth.connectTurbo(candidate.id);
      } catch {
        continue;
      }
      // A manual pair or a Turbo connected meanwhile wins. The late result is
      // dropped, not closed: two connections to one device share the underlying one.
      if (manualPairs > 0 || devices.state("turbo") === "connected") return;
      devices.pairTurbo(turbo);
      remember({ id: candidate.id, name: turbo.name });
      return;
    }
  };

  const search = () => {
    if (stops.length === 0 || busy || manualPairs > 0) return;
    busy = true;
    void findTurbo()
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
          if (known().some((k) => k.id === id)) search();
        });
        if (stopAdvertising) stops.push(stopAdvertising);
      } catch {
        // Advertisement watching is optional.
      }
      search();
    },
    search,
    remember: (_kind, device) => remember(device),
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
