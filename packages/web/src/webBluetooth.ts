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
  type PairStep,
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
  getAvailability?(): Promise<boolean>;
  addEventListener?(type: string, listener: (event: Event) => void): void;
  removeEventListener?(type: string, listener: (event: Event) => void): void;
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

/** Reports the steps of a manual pairing to whoever is logging them (the Devices module). */
type Trace = PairStep;
const noTrace: Trace = () => {};

/** A trace that goes quiet once the pairing is over, so later reconnects do not log as pairing steps. */
function untilDone(trace: Trace): { trace: Trace; done: () => void } {
  let over = false;
  return {
    trace: (event, detail) => {
      if (!over) trace(event, detail);
    },
    done: () => {
      over = true;
    },
  };
}

const errorOf = (error: unknown) =>
  error instanceof Error
    ? { name: error.name, message: error.message }
    : { name: "Error", message: String(error) };

/** Runs a step and records its duration and any error; rethrows the same error. */
async function traced<T>(
  trace: Trace,
  event: string,
  detail: Record<string, unknown>,
  step: () => Promise<T>,
  outcome: (result: T) => Record<string, unknown> = () => ({}),
): Promise<T> {
  const started = Date.now();
  try {
    const result = await step();
    trace(event, {
      ...detail,
      ok: true,
      ms: Date.now() - started,
      ...outcome(result),
    });
    return result;
  } catch (error) {
    trace(event, {
      ...detail,
      ok: false,
      ms: Date.now() - started,
      error: errorOf(error),
    });
    throw error;
  }
}

const bytesOf = (view: DataView) =>
  new Uint8Array(view.buffer, view.byteOffset, view.byteLength);

function linkTo(device: BluetoothDevice, trace: Trace = noTrace): FtmsLink {
  let controlPoint: Characteristic | null = null;
  let disconnectListener: () => void = () => {};
  let pendingResponse: ((bytes: Uint8Array) => void) | null = null;
  let intentional = false;

  device.addEventListener("gattserverdisconnected", () => {
    if (!intentional) disconnectListener();
  });

  const open = async () => {
    const server = await traced(trace, "connect", {}, () =>
      device.gatt!.connect(),
    );
    const { service, control } = await traced(
      trace,
      "services",
      {},
      async () => {
        const service = await server.getPrimaryService(FTMS_SERVICE);
        return {
          service,
          control: await service.getCharacteristic(CONTROL_POINT),
        };
      },
    );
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
      return traced(
        trace,
        "control",
        { opcode: request[0] },
        async () => {
          await controlPoint!.writeValueWithResponse(
            request as Uint8Array<ArrayBuffer>,
          );
          return response;
        },
        (bytes) => ({ response: Array.from(bytes) }),
      );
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
  trace: Trace = noTrace,
): Promise<T> {
  try {
    return await connect();
  } catch (error) {
    link.disconnect();
    trace("cleanup", { action: "disconnect" });
    throw error;
  }
}

function connectTurboWithRetry(
  device: BluetoothDevice,
  onError: (message: string) => void,
  trace: Trace = noTrace,
): Promise<FtmsTurbo> {
  let attempt = 0;
  return connectWithRetry(() => {
    const link = linkTo(device, trace);
    trace("attempt", { attempt: ++attempt });
    return closingOnFailure(
      link,
      () => connectFtmsTurbo(link, { wait, onError }),
      trace,
    );
  }, wait);
}

/** The Rider-facing words for a failed pairing; the raw browser error goes to the log only. */
function pairingFailure(label: string, raw: string): string {
  if (/refused to be controlled/i.test(raw))
    return `Another app, such as Zwift, may be controlling the ${label}. Close it and try again.`;
  const wake = label === "Turbo" ? "Spin the cranks to wake it" : "Wake it";
  return `Could not reach the ${label}. ${wake}, move closer and close other apps such as Zwift. Then try again.`;
}

type PairResult =
  | { ok: true; turbo: FtmsTurbo; id: string }
  | { ok: false; message: string };

/** Opens the browser chooser (must be called from a click) and takes control of the chosen Turbo. */
async function pairTurbo(
  onError: (message: string) => void,
  step?: PairStep,
  chosen: (device: BluetoothDevice) => void = () => {},
): Promise<PairResult> {
  const { trace, done } = untilDone(step ?? noTrace);
  const api = bluetooth();
  if (!api) {
    done();
    return { ok: false, message: bluetoothUnsupported };
  }
  try {
    const device = await traced(
      trace,
      "chooser",
      {},
      () => api.requestDevice({ filters: [{ services: [FTMS_SERVICE] }] }),
      (picked) => ({ id: picked.id, name: picked.name }),
    );
    chosen(device);
    const turbo = await connectTurboWithRetry(device, onError, trace);
    trace("outcome", { ok: true, id: device.id });
    return { ok: true, turbo, id: device.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pairing failed.";
    const result = {
      ok: false as const,
      message: /cancel|chosen/i.test(message)
        ? "No Turbo was chosen."
        : pairingFailure("Turbo", message),
    };
    trace("outcome", { ok: false, message: result.message, error: message });
    return result;
  } finally {
    done();
  }
}

function sensorLinkTo(
  device: BluetoothDevice,
  serviceId: number,
  characteristicId: number,
  trace: Trace = noTrace,
): SensorLink {
  let disconnectListener: () => void = () => {};
  let intentional = false;
  device.addEventListener("gattserverdisconnected", () => {
    if (!intentional) disconnectListener();
  });
  let listener: (data: Uint8Array) => void = () => {};
  const open = async () => {
    const server = await traced(trace, "connect", {}, () =>
      device.gatt!.connect(),
    );
    const characteristic = await traced(trace, "services", {}, async () =>
      (await server.getPrimaryService(serviceId)).getCharacteristic(
        characteristicId,
      ),
    );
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

type PairSensorResult =
  | { ok: true; sensor: Sensor; id: string }
  | { ok: false; message: string };

async function pairSensor(
  label: string,
  serviceId: number,
  characteristicId: number,
  connect: typeof connectHeartRateStrap,
  step?: PairStep,
  chosen: (device: BluetoothDevice) => void = () => {},
): Promise<PairSensorResult> {
  const { trace, done } = untilDone(step ?? noTrace);
  const api = bluetooth();
  if (!api) {
    done();
    return { ok: false, message: bluetoothUnsupported };
  }
  try {
    const device = await traced(
      trace,
      "chooser",
      {},
      () => api.requestDevice({ filters: [{ services: [serviceId] }] }),
      (picked) => ({ id: picked.id, name: picked.name }),
    );
    chosen(device);
    let attempt = 0;
    const sensor = await connectWithRetry(() => {
      trace("attempt", { attempt: ++attempt });
      const link = sensorLinkTo(device, serviceId, characteristicId, trace);
      return closingOnFailure(link, () => connect(link, { wait }), trace);
    }, wait);
    trace("outcome", { ok: true, id: device.id });
    return { ok: true, sensor, id: device.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pairing failed.";
    const result = {
      ok: false as const,
      message: /cancel|chosen/i.test(message)
        ? `No ${label} was chosen.`
        : pairingFailure(label, message),
    };
    trace("outcome", { ok: false, message: result.message, error: message });
    return result;
  } finally {
    done();
  }
}

/** Opens the browser chooser (from a click) for a heart-rate strap. */
const pairHeartRateStrap = (
  step?: PairStep,
  chosen?: (device: BluetoothDevice) => void,
) =>
  pairSensor(
    "heart-rate strap",
    HEART_RATE_SERVICE,
    HEART_RATE_MEASUREMENT,
    connectHeartRateStrap,
    step,
    chosen,
  );

/** Opens the browser chooser (from a click) for a power meter. */
const pairPowerMeter = (
  step?: PairStep,
  chosen?: (device: BluetoothDevice) => void,
) =>
  pairSensor(
    "power meter",
    CYCLING_POWER_SERVICE,
    CYCLING_POWER_MEASUREMENT,
    connectPowerMeter,
    step,
    chosen,
  );

/**
 * The Bluetooth port over Web Bluetooth: pairs by hand, lists permitted
 * devices and connects one. No policy. Reports the steps of each pairing to the caller.
 */
export function webBluetoothPort(): BluetoothPort {
  const seen = new Map<string, BluetoothDevice>();
  const chosen = (device: BluetoothDevice) => void seen.set(device.id, device);
  const permitted = async () => {
    const devices = (await bluetooth()?.getDevices?.()) ?? [];
    for (const device of devices) seen.set(device.id, device);
    return devices.map((d) => ({ id: d.id, name: d.name ?? "Device" }));
  };
  const find = async (id: string) => {
    if (!seen.has(id)) await permitted();
    return seen.get(id);
  };
  const adapter: BluetoothPort["adapter"] = bluetooth()?.getAvailability
    ? {
        available: async () => (await bluetooth()?.getAvailability?.()) ?? true,
        onChange(listener) {
          const api = bluetooth();
          const changed = (event: Event) =>
            listener((event as Event & { value?: boolean }).value !== false);
          api?.addEventListener?.("availabilitychange", changed);
          return () =>
            api?.removeEventListener?.("availabilitychange", changed);
        },
      }
    : undefined;
  return {
    permitted,
    ...(adapter ? { adapter } : {}),
    async pair(kind, step) {
      const result =
        kind === "turbo"
          ? await pairTurbo(() => {}, step, chosen)
          : kind === "strap"
            ? await pairHeartRateStrap(step, chosen)
            : await pairPowerMeter(step, chosen);
      if (!result.ok) return result;
      return {
        ok: true,
        id: result.id,
        device: "turbo" in result ? result.turbo : result.sensor,
      };
    },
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
