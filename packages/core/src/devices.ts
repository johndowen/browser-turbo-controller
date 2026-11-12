import type { BluetoothLog } from "./bluetoothLog.js";
import { type ConnectedDevices, connectedDevices } from "./connectedDevices.js";
import {
  type BluetoothPort,
  type DeviceMemory,
  type DeviceSearch,
  deviceSearch,
  type SearchTimer,
} from "./deviceSearch.js";

/**
 * The Rider's Turbo, heart-rate strap and power meter in one place: pairing
 * (by hand or found by the app), remembering and forgetting Known devices,
 * disconnecting, retrying, the state of each kind and its own log.
 */
export type Devices = ConnectedDevices & DeviceSearch;

/** Builds Devices from its three ports and, optionally, a log it records itself. */
export function devices(ports: {
  memory: DeviceMemory;
  bluetooth: BluetoothPort;
  timer: SearchTimer;
  /** Records everything Devices does. Null or absent records nothing. */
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
  // The owner has getters, so combine descriptors rather than spreading values.
  return Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(owner),
      ...Object.getOwnPropertyDescriptors(search),
      subscribe: { value: subscribe, enumerable: true },
    },
  ) as Devices;
}
