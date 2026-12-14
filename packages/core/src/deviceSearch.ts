import type { BluetoothLog } from "./bluetoothLog.js";
import type { ConnectedDevices, DeviceKind } from "./connectedDevices.js";
import type { Device, Turbo } from "./device.js";
import {
  logConnectedDevices,
  loggedBluetooth,
  loggedMemory,
} from "./deviceLogging.js";

export interface KnownDevice {
  readonly id: string;
  readonly name: string;
  readonly lastUsed: number;
}

export interface DeviceMemory {
  list(kind: DeviceKind): readonly KnownDevice[];
  remember(kind: DeviceKind, device: KnownDevice): void;
  forget(kind: DeviceKind, id: string): void;
  clear(): void;
}

export type PairOutcome =
  | { ok: true; id: string; device: Device }
  | { ok: false; message: string };

export type PairStep = (
  event: string,
  detail?: Record<string, unknown>,
) => void;

export interface BluetoothPort {
  permitted(): Promise<readonly { id: string; name: string }[]>;
  pair(kind: DeviceKind, step?: PairStep): Promise<PairOutcome>;
  connectTurbo(id: string): Promise<Turbo>;
  connectSensor(kind: "strap" | "meter", id: string): Promise<Device>;
  close(id: string): Promise<void>;
  revoke?(id: string): Promise<void>;
  adapter?: {
    available(): Promise<boolean>;
    onChange(listener: (available: boolean) => void): () => void;
  };
  onAdvertising?(listener: (id: string) => void): () => void;
}

export interface SearchTimer {
  now(): number;
  every(ms: number, fn: () => void): () => void;
}

export interface SearchHelp {
  readonly hint: string;
  readonly nudge: string | null;
}

export interface DeviceSearch {
  help(kind: DeviceKind): SearchHelp | null;
  adapterUnavailable(): boolean;
  subscribeAdapter(listener: () => void): () => void;
  start(): void;
  search(): void;
  needsFreshPair(kind: DeviceKind): readonly KnownDevice[];
  paused(kind: DeviceKind): readonly KnownDevice[];
  forget(kind: DeviceKind, id: string): void;
  forgetAll(): void;
  disconnect(kind: DeviceKind): void;
  reconnect(kind: DeviceKind): void;
  reconnectNow(kind: DeviceKind): void;
  pair(kind: DeviceKind): Promise<PairOutcome>;
  stop(): void;
}

const CONNECT_RETRIES = 3;
const CONNECT_RETRY_DELAY_MS = 500;

const isDroppedConnection = (error: unknown): boolean =>
  error instanceof Error && /GATT Server is disconnected/i.test(error.message);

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

export const isAdapterFailure = (error: unknown): boolean =>
  /adapter (is )?(not available|unavailable|off)|Bluetooth (is )?(turned off|unavailable)|Connection attempt failed/i.test(
    error instanceof Error ? error.message : String(error),
  );

const WAKE_HINTS: Record<DeviceKind, string> = {
  turbo: "Spin the pedals to wake the Turbo.",
  strap: "Put the heart-rate strap on to wake it.",
  meter: "Spin the cranks to wake the power meter.",
};
const STILL_NOT_FOUND_NUDGE =
  "Still not found. Is it on, in range and not connected to another app?";
export const NUDGE_AFTER_MS = 15_000;

const KINDS: readonly DeviceKind[] = ["turbo", "strap", "meter"];

const SEARCH_INTERVAL_MS = 15_000;

export function deviceSearch(ports: {
  memory: DeviceMemory;
  bluetooth: BluetoothPort;
  timer: SearchTimer;
  devices: ConnectedDevices;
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
  const quietSince: Partial<Record<DeviceKind, number>> = {};

  const known = (kind: DeviceKind): readonly KnownDevice[] => {
    try {
      return [...memory.list(kind)].sort((a, b) => b.lastUsed - a.lastUsed);
    } catch {
      return [];
    }
  };
  const remember = (kind: DeviceKind, device: { id: string; name: string }) => {
    pausedIds.delete(device.id);
    connectedIds[kind] = device.id;
    try {
      memory.remember(kind, { ...device, lastUsed: timer.now() });
    } catch {}
  };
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
    manualPairs > 0 ||
    devices.state(kind) === "connected" ||
    devices.link(kind) === "retrying";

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
      if (standAside(kind)) return;
      if (kind === "turbo") devices.pairTurbo(device as Turbo);
      else devices.pairSensor(kind, device);
      remember(kind, { id: candidate.id, name: device.name });
      return;
    }
  };

  const findAll = async () => {
    if (KINDS.every((kind) => known(kind).length === 0)) return;
    if (adapterDown()) return;
    permittedIds = null;
    const ids = new Set((await bluetooth.permitted()).map((p) => p.id));
    permittedIds = ids;
    const kinds = KINDS.filter(
      (kind) => !standAside(kind) && known(kind).length > 0,
    );
    for (const kind of kinds) {
      if (adapterDown()) return;
      try {
        await findKind(kind, ids);
      } catch {}
    }
  };

  const probeAdapter = () => {
    const adapter = bluetooth.adapter;
    if (!adapter) return;
    void adapter
      .available()
      .then(setAdapter)
      .catch(() => {});
  };

  let rerun = false;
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
        if (rerun) {
          rerun = false;
          search();
        }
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
          probeAdapter();
        }
      } catch {}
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
      } catch {}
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
      } catch {}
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
      } catch {}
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
    reconnectNow(kind) {
      if (devices.retryNow(kind)) return;
      for (const device of known(kind)) pausedIds.delete(device.id);
      quietSince[kind] = timer.now();
      if (busy) rerun = true;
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
