// Scripted fake navigator.bluetooth for scenarios with "fakeBluetooth" (issue #202).
// It is installed with addInitScript before the page loads, so the app's real Web Bluetooth glue
// (requestDevice, connect, getPrimaryService, startNotifications, control-point writes, drop and
// reconnect) runs against it. A plain browser-side script: it cannot import the test-only
// TypeScript fake in packages/web/src/testing, which is the same model.
//
// Scenario: "fakeBluetooth": { "devices": [{ "kind": "turbo" | "heart-rate-strap" | "power-meter",
//   "name": "...", "watts": 150, "cadence": 85, "bpm": 140, "unreachable": true }] }
// Steps: { "drop": "<name>" } loses the link and keeps the device out of range;
//        { "restore": "<name>" } brings it back in range so the app's reconnect succeeds.

export function installFakeBluetooth(devices) {
  const SERVICES = {
    turbo: { 6182: [0x2ad2, 0x2ad9] },
    "heart-rate-strap": { 6157: [0x2a37] },
    "power-meter": { 6168: [0x2a63] },
  };
  const make = (spec) => {
    const bytes = (kind) => {
      if (kind === "turbo") {
        // Indoor Bike Data: flags 0x0044, speed, cadence (0.5 rpm), power.
        const b = new Uint8Array(8);
        const v = new DataView(b.buffer);
        v.setUint16(0, 0x0044, true);
        v.setUint16(2, 2500, true);
        v.setUint16(4, (spec.cadence ?? 85) * 2, true);
        v.setInt16(6, spec.watts ?? 150, true);
        return b;
      }
      if (kind === "heart-rate-strap")
        return Uint8Array.from([0x00, spec.bpm ?? 140]);
      const b = new Uint8Array(4);
      new DataView(b.buffer).setInt16(2, spec.watts ?? 150, true);
      return b;
    };
    const device = new EventTarget();
    const chars = new Map();
    let connected = false;
    let inRange = true;
    const needLink = () => {
      if (!connected)
        throw new DOMException("GATT server is disconnected", "NetworkError");
    };
    const characteristic = (service, id) => {
      const key = `${service}/${id}`;
      if (!chars.has(key)) {
        const c = new EventTarget();
        c.notifying = false;
        c.startNotifications = async () => {
          needLink();
          c.notifying = true;
          return c;
        };
        c.writeValueWithResponse = async (value) => {
          needLink();
          const request = new Uint8Array(
            value.buffer ?? value,
            value.byteOffset ?? 0,
            value.byteLength,
          );
          deliver(c, Uint8Array.from([0x80, request[0], 0x01]));
        };
        c.id = id;
        chars.set(key, c);
      }
      return chars.get(key);
    };
    const deliver = (c, data) => {
      if (!c.notifying || !connected) return;
      c.value = new DataView(Uint8Array.from(data).buffer);
      c.dispatchEvent(new Event("characteristicvaluechanged"));
    };
    const lose = () => {
      if (!connected) return;
      connected = false;
      for (const c of chars.values()) c.notifying = false;
      device.dispatchEvent(new Event("gattserverdisconnected"));
    };
    const gatt = {
      get connected() {
        return connected;
      },
      async connect() {
        if (!inRange || spec.unreachable)
          throw new DOMException("Device is out of range", "NetworkError");
        connected = true;
        return gatt;
      },
      disconnect: lose,
      async getPrimaryService(service) {
        needLink();
        const offered = SERVICES[spec.kind][service];
        if (!offered) throw new DOMException("No service", "NotFoundError");
        return {
          getCharacteristic: async (id) => {
            needLink();
            if (!offered.includes(id))
              throw new DOMException("No characteristic", "NotFoundError");
            return characteristic(service, id);
          },
        };
      },
    };
    Object.assign(device, { name: spec.name, gatt, spec });
    // Live readings: a reading every 250 ms on the data characteristic of each started stream.
    setInterval(() => {
      for (const c of chars.values())
        if (c.id !== 0x2ad9) deliver(c, bytes(spec.kind));
    }, 250);
    device.drop = () => {
      inRange = false;
      lose();
    };
    device.restore = () => {
      inRange = true;
    };
    // "unreachable": the chooser offers it but every connect fails, like a Turbo in another building.
    device.available = () => (spec.unreachable || inRange) && !connected;
    return device;
  };
  const list = devices.map(make);
  window.__fakeBluetooth = list;
  const find = (name) => list.find((d) => d.name === name);
  window.__fakeBluetoothDrop = (name) => find(name)?.drop();
  window.__fakeBluetoothRestore = (name) => find(name)?.restore();
  // The adapter: { "adapter": false } stops it responding, { "adapter": true } brings it back.
  const adapterEvents = new EventTarget();
  let adapterUp = true;
  window.__fakeBluetoothAdapter = (up) => {
    adapterUp = up;
    const event = new Event("availabilitychange");
    event.value = up;
    adapterEvents.dispatchEvent(event);
  };
  Object.defineProperty(navigator, "bluetooth", {
    configurable: true,
    value: {
      getAvailability: async () => adapterUp,
      addEventListener: (type, fn) => adapterEvents.addEventListener(type, fn),
      removeEventListener: (type, fn) =>
        adapterEvents.removeEventListener(type, fn),
      async requestDevice(request) {
        const wanted = (request.filters ?? []).flatMap((f) => f.services ?? []);
        const found = list.find(
          (d) => d.available() && wanted.some((s) => SERVICES[d.spec.kind][s]),
        );
        if (!found)
          throw new DOMException(
            "User cancelled the requestDevice() chooser.",
            "NotFoundError",
          );
        return found;
      },
      getDevices: async () => [],
    },
  });
}
