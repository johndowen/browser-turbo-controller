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
  stop(): void;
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
    if (devices.state("turbo") === "connected") return;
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
      // A Turbo connected meanwhile wins. The late result is dropped, not
      // closed: two connections to one device share the underlying one.
      if (devices.state("turbo") === "connected") return;
      devices.pairTurbo(turbo);
      remember({ id: candidate.id, name: turbo.name });
      return;
    }
  };

  const search = () => {
    if (stops.length === 0 || busy) return;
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
    stop() {
      for (const stop of stops) stop();
      stops = [];
    },
  };
}
