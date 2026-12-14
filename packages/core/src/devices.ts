import type { BluetoothLog } from "./bluetoothLog.js";
import {
  type ConnectedDevices,
  connectedDevices,
  type DeviceKind,
} from "./connectedDevices.js";
import type { Device, Reading, Turbo } from "./device.js";
import {
  type BluetoothPort,
  type DeviceMemory,
  type DeviceSearch,
  deviceSearch,
  type SearchTimer,
} from "./deviceSearch.js";

export type Devices = ConnectedDevices &
  DeviceSearch & {
    device(kind: "turbo"): Turbo;
    device(kind: "strap" | "meter"): Device;
    device(kind: DeviceKind): Device;
  };

const NOTHING: Reading = { power: null, cadence: null, heartRate: null };

function stableHandle(owner: ConnectedDevices, kind: DeviceKind): Turbo {
  const listeners = new Set<(connected: boolean) => void>();
  const current = (): Turbo | null => {
    if (kind === "turbo") return owner.turbo;
    const sensor = owner[kind];
    return sensor
      ? Object.assign(sensor, { setTargetPower: () => undefined })
      : null;
  };
  let bound: Device | null = null;
  let unbind: (() => void) | null = null;
  let last = false;
  const notify = () => {
    const now = current()?.connected === true;
    if (now === last) return;
    last = now;
    for (const listener of [...listeners]) listener(now);
  };
  const rebind = () => {
    const next = current();
    if (next !== bound) {
      unbind?.();
      bound = next;
      unbind = next ? next.onConnectionChange(notify) : null;
    }
    notify();
  };
  owner.subscribe(rebind);
  rebind();
  return {
    get name() {
      return current()?.name ?? "";
    },
    get connected() {
      return current()?.connected === true;
    },
    get retrying() {
      const device = current();
      return device !== null && !device.connected && device.retrying === true;
    },
    reading: () => current()?.reading() ?? NOTHING,
    onConnectionChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setTargetPower: (watts) => current()?.setTargetPower(watts),
  };
}

export function devices(ports: {
  memory: DeviceMemory;
  bluetooth: BluetoothPort;
  timer: SearchTimer;
  log?: BluetoothLog | null | undefined;
}): Devices {
  const owner = connectedDevices();
  const search = deviceSearch({ ...ports, devices: owner });
  const subscribe = (listener: () => void) => {
    const stops = [
      owner.subscribe(listener),
      search.subscribeAdapter(listener),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  };
  const handles: Partial<Record<DeviceKind, Turbo>> = {};
  const device = (kind: DeviceKind): Turbo =>
    (handles[kind] ??= stableHandle(owner, kind));
  return Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(owner),
      ...Object.getOwnPropertyDescriptors(search),
      subscribe: { value: subscribe, enumerable: true },
      device: { value: device, enumerable: true },
    },
  ) as Devices;
}
