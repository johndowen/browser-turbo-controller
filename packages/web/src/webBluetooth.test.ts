// The Web Bluetooth glue, run against the fake Web Bluetooth with the same
// recorded bytes as the contract suites.

import {
  CONTROL_POINT,
  CYCLING_POWER_MEASUREMENT,
  HEART_RATE_MEASUREMENT,
  INDOOR_BIKE_DATA,
} from "@turbo/core";
import {
  bikeDataFixture,
  cyclingPowerFixture,
  heartRateFixture,
} from "@turbo/core/recordedBytes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createFakeBluetooth,
  type FakeBluetooth,
  heartRateStrapSpec,
  installFakeBluetooth,
  powerMeterSpec,
  turboSpec,
} from "./testing/fakeWebBluetooth";
import {
  bluetoothSupported,
  bluetoothUnsupported,
  pairHeartRateStrap,
  pairPowerMeter,
  pairTurbo,
} from "./webBluetooth";

const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

let fake: FakeBluetooth;
let restore: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  fake = createFakeBluetooth();
  restore = installFakeBluetooth(fake);
});
afterEach(() => {
  restore();
  vi.useRealTimers();
});

async function pairedTurbo() {
  const device = fake.add(turboSpec());
  const result = await pairTurbo(() => {});
  if (!result.ok) throw new Error(result.message);
  return { device, turbo: result.turbo };
}

describe("Turbo over Web Bluetooth", () => {
  it("gives live power and cadence from recorded bytes", async () => {
    const { device, turbo } = await pairedTurbo();
    expect(turbo.name).toBe("Fake Turbo");
    device.notify(INDOOR_BIKE_DATA, bikeDataFixture(180, 88));
    expect(turbo.reading().power).toBe(180);
    expect(turbo.reading().cadence).toBe(88);
  });

  it("takes control, starts, then sets target power in order, and each is acknowledged", async () => {
    const { device, turbo } = await pairedTurbo();
    turbo.setTargetPower(150);
    await flush();
    turbo.setTargetPower(210);
    await flush();
    expect(device.writes.map((w) => [...w])).toEqual([
      [0x00],
      [0x07],
      [0x05, 150, 0],
      [0x05, 210, 0],
    ]);
  });

  it("reports a drop, then resumes readings after a reconnect", async () => {
    const { device, turbo } = await pairedTurbo();
    const seen: boolean[] = [];
    turbo.onConnectionChange((c) => seen.push(c));
    device.notify(INDOOR_BIKE_DATA, bikeDataFixture(150, 90));
    device.drop();
    expect(seen).toEqual([false]);
    expect(turbo.reading().power).toBeNull();

    await vi.advanceTimersByTimeAsync(2000); // still out of range
    expect(turbo.connected).toBe(false);

    device.restore();
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen).toEqual([false, true]);
    device.notify(INDOOR_BIKE_DATA, bikeDataFixture(205, 91));
    expect(turbo.reading().power).toBe(205);
  });

  it("does not report a drop when the Rider disconnects on purpose", async () => {
    const { device, turbo } = await pairedTurbo();
    const seen: boolean[] = [];
    turbo.onConnectionChange((c) => seen.push(c));
    turbo.close();
    expect(device.connected).toBe(false);
    expect(seen).toEqual([false]);
  });

  it("says no Turbo was chosen when the chooser finds none", async () => {
    const result = await pairTurbo(() => {});
    expect(result).toEqual({ ok: false, message: "No Turbo was chosen." });
  });
});

describe("sensors over Web Bluetooth", () => {
  it("gives heart rate readings from a strap", async () => {
    const device = fake.add(heartRateStrapSpec());
    const result = await pairHeartRateStrap();
    if (!result.ok) throw new Error(result.message);
    device.notify(HEART_RATE_MEASUREMENT, heartRateFixture(142));
    expect(result.sensor.reading().heartRate).toBe(142);
  });

  it("gives power readings from a power meter", async () => {
    const device = fake.add(powerMeterSpec());
    const result = await pairPowerMeter();
    if (!result.ok) throw new Error(result.message);
    device.notify(CYCLING_POWER_MEASUREMENT, cyclingPowerFixture(230));
    expect(result.sensor.reading().power).toBe(230);
  });

  it("reports a dropped strap and resumes after a reconnect", async () => {
    const device = fake.add(heartRateStrapSpec());
    const result = await pairHeartRateStrap();
    if (!result.ok) throw new Error(result.message);
    device.drop();
    expect(result.sensor.connected).toBe(false);
    device.restore();
    await vi.advanceTimersByTimeAsync(2000);
    expect(result.sensor.connected).toBe(true);
    device.notify(HEART_RATE_MEASUREMENT, heartRateFixture(120));
    expect(result.sensor.reading().heartRate).toBe(120);
  });

  it("says no strap was chosen when none is found", async () => {
    expect(await pairHeartRateStrap()).toEqual({
      ok: false,
      message: "No heart-rate strap was chosen.",
    });
  });
});

describe("a failed pairing", () => {
  const refusing = (): ReturnType<typeof turboSpec> => ({
    ...turboSpec(),
    answerWrite: (characteristic, request) =>
      characteristic === CONTROL_POINT
        ? Uint8Array.from([0x80, request[0] ?? 0, 0x03])
        : null,
  });

  it("disconnects a Turbo that refuses control", async () => {
    const device = fake.add(refusing());
    const result = await pairTurbo(() => {});
    expect(result.ok).toBe(false);
    expect(device.connected).toBe(false);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(device.connected).toBe(false);
  });

  it("disconnects a Turbo that does not answer in time", async () => {
    const device = fake.add({ ...turboSpec(), answerWrite: () => null });
    const pairing = pairTurbo(() => {});
    await vi.advanceTimersByTimeAsync(6000);
    const result = await pairing;
    expect(result.ok).toBe(false);
    expect(device.connected).toBe(false);
    device.restore();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(device.connected).toBe(false);
  });

  it("disconnects a sensor whose notifications cannot start", async () => {
    const device = fake.add(heartRateStrapSpec());
    const original = device.characteristic.bind(device);
    device.characteristic = (service, id) => {
      const found = original(service, id);
      found.startNotifications = async () => {
        throw new Error("Notifications failed");
      };
      return found;
    };
    const result = await pairHeartRateStrap();
    expect(result.ok).toBe(false);
    expect(device.connected).toBe(false);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(device.connected).toBe(false);
  });

  it("leaves nothing connected when the retry of the first connection fails", async () => {
    const device = fake.add(turboSpec());
    const connect = device.gatt.connect.bind(device.gatt);
    let attempts = 0;
    device.gatt.connect = async () => {
      attempts++;
      const gatt = await connect();
      if (attempts === 1) {
        device.gatt.connected = false;
        throw new DOMException("GATT Server is disconnected.", "NetworkError");
      }
      return gatt;
    };
    const original = device.characteristic.bind(device);
    device.characteristic = (service, id) => {
      const found = original(service, id);
      found.startNotifications = async () => {
        throw new Error("Notifications failed");
      };
      return found;
    };
    const pairing = pairTurbo(() => {});
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await pairing).ok).toBe(false);
    expect(device.connected).toBe(false);
  });
});

describe("a browser without Web Bluetooth", () => {
  it("gives the documented message for every kind of device", async () => {
    restore();
    restore = installFakeBluetooth(null);
    expect(bluetoothSupported()).toBe(false);
    const expected = { ok: false, message: bluetoothUnsupported };
    expect(await pairTurbo(() => {})).toEqual(expected);
    expect(await pairHeartRateStrap()).toEqual(expected);
    expect(await pairPowerMeter()).toEqual(expected);
  });
});

describe("the fake's optional granted-device parts", () => {
  it("lists granted devices and forgets one", async () => {
    const device = fake.add(turboSpec(), { granted: true });
    const api = fake.api as {
      getDevices(): Promise<unknown[]>;
    };
    expect(await api.getDevices()).toEqual([device]);
    await (device as unknown as { forget(): Promise<void> }).forget();
    expect(await api.getDevices()).toEqual([]);
  });

  it("can leave them out, as a browser without them does", () => {
    const bare = createFakeBluetooth({ grantedDevices: false });
    expect("getDevices" in bare.api).toBe(false);
    expect("forget" in bare.add(turboSpec())).toBe(false);
  });
});
