import type { BluetoothLog } from "./bluetoothLog.js";
import { type ConnectedDevices, connectedDevices } from "./connectedDevices.js";
import {
  type BluetoothPort,
  type DeviceMemory,
  type DeviceSearch,
  deviceSearch,
  type SearchTimer,
} from "./deviceSearch.js";

export type Devices = ConnectedDevices & DeviceSearch;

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
  return Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(owner),
      ...Object.getOwnPropertyDescriptors(search),
      subscribe: { value: subscribe, enumerable: true },
    },
  ) as Devices;
}
