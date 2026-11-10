// A fake of the browser's Web Bluetooth interface, for tests only. Nothing in
// the app imports it, so it never reaches the production bundle.
//
// A test describes a Turbo, a heart-rate strap or a power meter, installs the
// fake, and then plays recorded notification bytes, reads back the writes to
// the Turbo's control point, and drops and restores the connection on demand.
import {
  CONTROL_POINT,
  CYCLING_POWER_MEASUREMENT,
  CYCLING_POWER_SERVICE,
  FTMS_SERVICE,
  HEART_RATE_MEASUREMENT,
  HEART_RATE_SERVICE,
  INDOOR_BIKE_DATA,
} from "@turbo/core";
import { controlPointSuccess } from "@turbo/core/recordedBytes";

export interface FakeDeviceSpec {
  name: string;
  /** Service id to the characteristic ids it offers. */
  services: Record<number, number[]>;
  /** Answers a write to a characteristic; the bytes are notified back on it. */
  answerWrite?: (
    characteristic: number,
    request: Uint8Array,
  ) => Uint8Array | null;
}

const notFound = (what: string) => new DOMException(what, "NotFoundError");

class FakeCharacteristic extends EventTarget {
  value: DataView | undefined;
  notifying = false;
  constructor(
    private readonly device: FakeDevice,
    readonly id: number,
  ) {
    super();
  }
  async startNotifications() {
    this.device.requireConnected();
    this.notifying = true;
    return this;
  }
  async writeValueWithResponse(value: BufferSource) {
    this.device.requireConnected();
    const request = ArrayBuffer.isView(value)
      ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
      : new Uint8Array(value);
    this.device.writes.push(Uint8Array.from(request));
    const answer = this.device.spec.answerWrite?.(this.id, request);
    if (answer) queueMicrotask(() => this.deliver(answer));
  }
  /** Sets the value and tells listeners, if notifications were started and the link is up. */
  deliver(bytes: Uint8Array) {
    if (!this.notifying || !this.device.connected) return;
    this.value = new DataView(Uint8Array.from(bytes).buffer);
    this.dispatchEvent(new Event("characteristicvaluechanged"));
  }
}

class FakeGatt {
  connected = false;
  constructor(private readonly device: FakeDevice) {}
  async connect() {
    if (!this.device.inRange)
      throw new DOMException("Device is out of range", "NetworkError");
    this.connected = true;
    return this;
  }
  disconnect() {
    this.device.lose();
  }
  async getPrimaryService(service: number) {
    this.device.requireConnected();
    if (!this.device.spec.services[service])
      throw notFound(`No service ${service.toString(16)}`);
    return {
      getCharacteristic: async (characteristic: number) => {
        this.device.requireConnected();
        return this.device.characteristic(service, characteristic);
      },
    };
  }
}

export class FakeDevice extends EventTarget {
  readonly gatt = new FakeGatt(this);
  /** Every write to a characteristic with a response, in order. */
  readonly writes: Uint8Array[] = [];
  inRange = true;
  forgotten = false;
  private readonly characteristics = new Map<string, FakeCharacteristic>();
  constructor(
    readonly spec: FakeDeviceSpec,
    private readonly onForget: (device: FakeDevice) => void,
    readonly forgettable: boolean,
  ) {
    super();
    if (forgettable)
      Object.defineProperty(this, "forget", {
        value: async () => {
          this.forgotten = true;
          this.onForget(this);
        },
      });
  }
  get name() {
    return this.spec.name;
  }
  get connected() {
    return this.gatt.connected;
  }
  requireConnected() {
    if (!this.connected)
      throw new DOMException("GATT server is disconnected", "NetworkError");
  }
  characteristic(service: number, id: number) {
    if (!this.spec.services[service]?.includes(id))
      throw notFound(`No characteristic ${id.toString(16)}`);
    const key = `${service}/${id}`;
    let found = this.characteristics.get(key);
    if (!found) {
      found = new FakeCharacteristic(this, id);
      this.characteristics.set(key, found);
    }
    return found;
  }
  /** Plays recorded notification bytes on a characteristic. */
  notify(characteristic: number, bytes: Uint8Array) {
    for (const [key, found] of this.characteristics)
      if (key.endsWith(`/${characteristic}`)) found.deliver(bytes);
  }
  /** The connection is lost (the Turbo goes out of range): the Rider's device reports the disconnect event. */
  drop() {
    this.inRange = false;
    this.lose();
  }
  /** The device is back in range; the app must connect again, as with a real device. */
  restore() {
    this.inRange = true;
  }
  lose() {
    if (!this.gatt.connected) return;
    this.gatt.connected = false;
    for (const found of this.characteristics.values()) found.notifying = false;
    this.dispatchEvent(new Event("gattserverdisconnected"));
  }
}

/** A Turbo: Indoor Bike Data notifications, and a control point that answers every request with success. */
export const turboSpec = (name = "Fake Turbo"): FakeDeviceSpec => ({
  name,
  services: { [FTMS_SERVICE]: [INDOOR_BIKE_DATA, CONTROL_POINT] },
  answerWrite: (characteristic, request) =>
    characteristic === CONTROL_POINT
      ? controlPointSuccess(request[0] ?? 0)
      : null,
});

export const heartRateStrapSpec = (
  name = "Fake Heart Rate Strap",
): FakeDeviceSpec => ({
  name,
  services: { [HEART_RATE_SERVICE]: [HEART_RATE_MEASUREMENT] },
});

export const powerMeterSpec = (name = "Fake Power Meter"): FakeDeviceSpec => ({
  name,
  services: { [CYCLING_POWER_SERVICE]: [CYCLING_POWER_MEASUREMENT] },
});

export interface FakeBluetoothOptions {
  /** Models getDevices() and device.forget(), which are optional in Web Bluetooth. Default: on. */
  grantedDevices?: boolean;
}

export interface FakeBluetooth {
  /** The object that stands in for navigator.bluetooth. */
  readonly api: object;
  /** Adds a device in range and returns it, so the test can drive it. */
  add(spec: FakeDeviceSpec, options?: { granted?: boolean }): FakeDevice;
  /** Devices the Rider has granted (paired before, or chosen in the chooser). */
  granted(): FakeDevice[];
}

export function createFakeBluetooth(
  options: FakeBluetoothOptions = {},
): FakeBluetooth {
  const withListing = options.grantedDevices ?? true;
  const devices: FakeDevice[] = [];
  const granted = new Set<FakeDevice>();
  const add: FakeBluetooth["add"] = (spec, opts) => {
    const device = new FakeDevice(
      spec,
      (gone) => granted.delete(gone),
      withListing,
    );
    devices.push(device);
    if (opts?.granted) granted.add(device);
    return device;
  };
  const api: Record<string, unknown> = {
    async requestDevice(request: { filters?: { services?: number[] }[] }) {
      const wanted = request.filters?.flatMap((f) => f.services ?? []) ?? [];
      const found = devices.find(
        (d) =>
          d.inRange &&
          !d.connected &&
          wanted.some((service) => d.spec.services[service]),
      );
      if (!found) throw notFound("User cancelled the requestDevice() chooser.");
      granted.add(found);
      return found;
    },
  };
  if (withListing) api.getDevices = async () => [...granted];
  return { api, add, granted: () => [...granted] };
}

/** Lets a test run with this fake as navigator.bluetooth. Call the returned function to restore. */
export function installFakeBluetooth(fake: FakeBluetooth | null): () => void {
  const original = Object.getOwnPropertyDescriptor(navigator, "bluetooth");
  Object.defineProperty(navigator, "bluetooth", {
    configurable: true,
    value: fake?.api,
  });
  return () => {
    if (original) Object.defineProperty(navigator, "bluetooth", original);
    else Reflect.deleteProperty(navigator, "bluetooth");
  };
}
