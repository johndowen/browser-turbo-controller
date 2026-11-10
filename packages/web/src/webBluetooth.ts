// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
// Web Bluetooth glue for the FTMS adapter: the only place that touches
// navigator.bluetooth. Chromium only (docs/adr/0002).
import {
  type BluetoothPort,
  CONTROL_POINT,
  CYCLING_POWER_MEASUREMENT,
  CYCLING_POWER_SERVICE,
  connectFtmsTurbo,
  connectHeartRateStrap,
  connectPowerMeter,
  connectWithRetry,
  FTMS_SERVICE,
  type FtmsLink,
  type FtmsTurbo,
  HEART_RATE_MEASUREMENT,
  HEART_RATE_SERVICE,
  INDOOR_BIKE_DATA,
  type Sensor,
  type SensorLink,
} from "@turbo/core";

// Web Bluetooth is not in TypeScript's DOM lib; these are the parts used here.
interface Characteristic extends EventTarget {
  readonly value?: DataView;
  startNotifications(): Promise<Characteristic>;
  writeValueWithResponse(value: BufferSource): Promise<void>;
}
interface GattServer {
  readonly connected: boolean;
  connect(): Promise<GattServer>;
  disconnect(): void;
  getPrimaryService(service: number): Promise<{
    getCharacteristic(characteristic: number): Promise<Characteristic>;
  }>;
}
interface BluetoothDevice extends EventTarget {
  readonly id: string;
  readonly name?: string;
  readonly gatt?: GattServer;
  forget?(): Promise<void>;
}
interface BluetoothApi {
  requestDevice(options: {
    filters: { services: number[] }[];
  }): Promise<BluetoothDevice>;
  getDevices?(): Promise<BluetoothDevice[]>;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function bluetooth(): BluetoothApi | null {
  const api = (navigator as Navigator & { bluetooth?: BluetoothApi }).bluetooth;
  return api ?? null;
}

export const bluetoothUnsupported =
  "This browser cannot talk to a Turbo: Web Bluetooth is only available in Chrome or Edge on Mac, Windows, Linux and Android " +
  "(not Safari, Firefox or any iPhone or iPad browser). Use the simulated Turbo, or open the app in a Chromium browser.";

export const bluetoothSupported = (): boolean => bluetooth() !== null;

const bytesOf = (view: DataView) =>
  new Uint8Array(view.buffer, view.byteOffset, view.byteLength);

function linkTo(device: BluetoothDevice): FtmsLink {
  let controlPoint: Characteristic | null = null;
  let disconnectListener: () => void = () => {};
  let pendingResponse: ((bytes: Uint8Array) => void) | null = null;
  let intentional = false;

  device.addEventListener("gattserverdisconnected", () => {
    if (!intentional) disconnectListener();
  });

  const open = async () => {
    const server = await device.gatt!.connect();
    const service = await server.getPrimaryService(FTMS_SERVICE);
    const control = await service.getCharacteristic(CONTROL_POINT);
    control.addEventListener("characteristicvaluechanged", (event) => {
      const value = (event.target as Characteristic).value;
      if (value) pendingResponse?.(bytesOf(value));
    });
    await control.startNotifications();
    controlPoint = control;
    return service;
  };

  let service: Awaited<ReturnType<typeof open>> | null = null;
  return {
    name: device.name ?? "Turbo",
    async subscribeBikeData(listener) {
      service ??= await open();
      const data = await service.getCharacteristic(INDOOR_BIKE_DATA);
      data.addEventListener("characteristicvaluechanged", (event) => {
        const value = (event.target as Characteristic).value;
        if (value) listener(bytesOf(value));
      });
      await data.startNotifications();
    },
    async writeControlPoint(request) {
      if (!controlPoint) throw new Error("Not connected");
      const response = new Promise<Uint8Array>((resolve, reject) => {
        pendingResponse = resolve;
        setTimeout(() => reject(new Error("The Turbo did not answer.")), 5000);
      });
      await controlPoint.writeValueWithResponse(
        request as Uint8Array<ArrayBuffer>,
      );
      return response;
    },
    onDisconnect: (listener) => void (disconnectListener = listener),
    async reconnect() {
      if (intentional) return false;
      try {
        service = await open();
        return true;
      } catch {
        return false;
      }
    },
    disconnect() {
      intentional = true;
      device.gatt?.disconnect();
    },
  };
}

/**
 * Runs a connect; if it fails after the connection opened, disconnects the
 * device on purpose (which also stops any reconnecting) so the browser does
 * not keep holding it and the next attempt starts clean.
 */
async function closingOnFailure<T>(
  link: { disconnect(): void },
  connect: () => Promise<T>,
): Promise<T> {
  try {
    return await connect();
  } catch (error) {
    link.disconnect();
    throw error;
  }
}

function connectTurboWithRetry(
  device: BluetoothDevice,
  onError: (message: string) => void,
): Promise<FtmsTurbo> {
  return connectWithRetry(() => {
    const link = linkTo(device);
    return closingOnFailure(link, () =>
      connectFtmsTurbo(link, { wait, onError }),
    );
  }, wait);
}

export type PairResult =
  | { ok: true; turbo: FtmsTurbo; id: string }
  | { ok: false; message: string };

/** Opens the browser chooser (must be called from a click) and takes control of the chosen Turbo. */
export async function pairTurbo(
  onError: (message: string) => void,
): Promise<PairResult> {
  const api = bluetooth();
  if (!api) return { ok: false, message: bluetoothUnsupported };
  try {
    const device = await api.requestDevice({
      filters: [{ services: [FTMS_SERVICE] }],
    });
    const turbo = await connectTurboWithRetry(device, onError);
    return { ok: true, turbo, id: device.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pairing failed.";
    return {
      ok: false,
      message: /cancel|chosen/i.test(message)
        ? "No Turbo was chosen."
        : `Could not pair the Turbo: ${message}`,
    };
  }
}

function sensorLinkTo(
  device: BluetoothDevice,
  serviceId: number,
  characteristicId: number,
): SensorLink {
  let disconnectListener: () => void = () => {};
  let intentional = false;
  device.addEventListener("gattserverdisconnected", () => {
    if (!intentional) disconnectListener();
  });
  let listener: (data: Uint8Array) => void = () => {};
  const open = async () => {
    const server = await device.gatt!.connect();
    const service = await server.getPrimaryService(serviceId);
    const characteristic = await service.getCharacteristic(characteristicId);
    characteristic.addEventListener("characteristicvaluechanged", (event) => {
      const value = (event.target as Characteristic).value;
      if (value) listener(bytesOf(value));
    });
    await characteristic.startNotifications();
  };
  return {
    name: device.name ?? "Sensor",
    async subscribe(next) {
      listener = next;
      await open();
    },
    onDisconnect: (next) => void (disconnectListener = next),
    async reconnect() {
      if (intentional) return false;
      try {
        await open();
        return true;
      } catch {
        return false;
      }
    },
    disconnect() {
      intentional = true;
      device.gatt?.disconnect();
    },
  };
}

export type PairSensorResult =
  | { ok: true; sensor: Sensor; id: string }
  | { ok: false; message: string };

async function pairSensor(
  label: string,
  serviceId: number,
  characteristicId: number,
  connect: typeof connectHeartRateStrap,
): Promise<PairSensorResult> {
  const api = bluetooth();
  if (!api) return { ok: false, message: bluetoothUnsupported };
  try {
    const device = await api.requestDevice({
      filters: [{ services: [serviceId] }],
    });
    const link = sensorLinkTo(device, serviceId, characteristicId);
    const sensor = await closingOnFailure(link, () => connect(link, { wait }));
    return { ok: true, sensor, id: device.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pairing failed.";
    return {
      ok: false,
      message: /cancel|chosen/i.test(message)
        ? `No ${label} was chosen.`
        : `Could not pair the ${label}: ${message}`,
    };
  }
}

/** Opens the browser chooser (from a click) for a heart-rate strap. */
export const pairHeartRateStrap = () =>
  pairSensor(
    "heart-rate strap",
    HEART_RATE_SERVICE,
    HEART_RATE_MEASUREMENT,
    connectHeartRateStrap,
  );

/** Opens the browser chooser (from a click) for a power meter. */
export const pairPowerMeter = () =>
  pairSensor(
    "power meter",
    CYCLING_POWER_SERVICE,
    CYCLING_POWER_MEASUREMENT,
    connectPowerMeter,
  );

/** The Bluetooth port for the automatic search: lists permitted devices and connects one. No policy. */
export function webBluetoothPort(): BluetoothPort {
  const seen = new Map<string, BluetoothDevice>();
  const permitted = async () => {
    const devices = (await bluetooth()?.getDevices?.()) ?? [];
    for (const device of devices) seen.set(device.id, device);
    return devices.map((d) => ({ id: d.id, name: d.name ?? "Device" }));
  };
  const find = async (id: string) => {
    if (!seen.has(id)) await permitted();
    return seen.get(id);
  };
  return {
    permitted,
    async close(id) {
      (await find(id))?.gatt?.disconnect();
    },
    async revoke(id) {
      await (await find(id))?.forget?.();
    },
    async connectTurbo(id) {
      const device = seen.get(id);
      if (!device) throw new Error("Device not permitted");
      return connectTurboWithRetry(device, () => {});
    },
    async connectSensor(kind, id) {
      const device = seen.get(id);
      if (!device) throw new Error("Device not permitted");
      const strap = kind === "strap";
      return connectWithRetry(() => {
        const link = sensorLinkTo(
          device,
          strap ? HEART_RATE_SERVICE : CYCLING_POWER_SERVICE,
          strap ? HEART_RATE_MEASUREMENT : CYCLING_POWER_MEASUREMENT,
        );
        return closingOnFailure(link, () =>
          (strap ? connectHeartRateStrap : connectPowerMeter)(link, { wait }),
        );
      }, wait);
    },
  };
}
