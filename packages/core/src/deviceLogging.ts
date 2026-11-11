import type { BluetoothLog } from "./bluetoothLog.js";
import type { ConnectedDevices, DeviceKind } from "./connectedDevices.js";
import type { Device } from "./device.js";
import type { BluetoothPort, DeviceMemory } from "./deviceSearch.js";

// Internal to Devices: deviceSearch records its own log with these.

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
    pair: (kind, step) => port.pair(kind, step),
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
