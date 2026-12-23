import {
  type BluetoothLog,
  type BluetoothLogEntry,
  bluetoothLog,
  CONTROL_POINT,
  CYCLING_POWER_MEASUREMENT,
  type FtmsTurbo,
  HEART_RATE_MEASUREMENT,
  INDOOR_BIKE_DATA,
  type Sensor,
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
  webBluetoothPort,
} from "./webBluetooth";

const through = async (
  kind: "turbo" | "strap" | "meter",
  log?: BluetoothLog | null,
) => {
  const result = await webBluetoothPort().pair(
    kind,
    log
      ? (event, detail) => log.record("pairing", event, { kind, ...detail })
      : undefined,
  );
  return result.ok
    ? {
        ok: true as const,
        id: result.id,
        turbo: result.device as FtmsTurbo,
        sensor: result.device as Sensor,
      }
    : result;
};
const pairTurbo = (_onError: () => void, log?: BluetoothLog | null) =>
  through("turbo", log);
const pairHeartRateStrap = (log?: BluetoothLog | null) => through("strap", log);
const pairPowerMeter = (log?: BluetoothLog | null) => through("meter", log);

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

    await vi.advanceTimersByTimeAsync(2000);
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

describe("the log of a manual pairing", () => {
  const newLog = () => {
    const stored = new Map<string, string>();
    return bluetoothLog({
      now: () => Date.now(),
      storage: {
        getItem: (k) => stored.get(k) ?? null,
        setItem: (k, v) => void stored.set(k, v),
      },
    });
  };
  const events = (log: ReturnType<typeof newLog>) =>
    log.entries().map((e: BluetoothLogEntry) => e.event);
  const entry = (log: ReturnType<typeof newLog>, event: string) =>
    log.entries().find((e) => e.event === event)?.detail as Record<
      string,
      unknown
    >;

  it("records the chooser, device, attempt, services, control and outcome of a Turbo", async () => {
    const log = newLog();
    fake.add(turboSpec());
    expect((await pairTurbo(() => {}, log)).ok).toBe(true);
    expect(events(log)).toEqual(
      expect.arrayContaining([
        "chooser",
        "attempt",
        "connect",
        "services",
        "control",
        "outcome",
      ]),
    );
    expect(entry(log, "chooser")).toMatchObject({
      kind: "turbo",
      ok: true,
      name: "Fake Turbo",
    });
    expect(entry(log, "connect")).toMatchObject({ ok: true });
    expect(entry(log, "connect").ms).toBeTypeOf("number");
    expect(entry(log, "control")).toMatchObject({ opcode: 0, ok: true });
    expect(entry(log, "outcome")).toMatchObject({ ok: true });
    expect(events(log)).not.toContain("cleanup");
    expect(log.entries().every((e) => e.source === "pairing")).toBe(true);
  });

  it("keeps the raw browser error beside the Rider's message", async () => {
    const log = newLog();
    const device = fake.add(turboSpec());
    device.gatt.connect = async () => {
      throw new DOMException("Connection attempt failed.", "NetworkError");
    };
    await pairTurbo(() => {}, log);
    expect(entry(log, "outcome")).toMatchObject({
      ok: false,
      error: "Connection attempt failed.",
    });
  });

  it("records a chooser that finds nothing", async () => {
    const log = newLog();
    await pairTurbo(() => {}, log);
    expect(entry(log, "chooser")).toMatchObject({ ok: false });
    expect(entry(log, "outcome")).toMatchObject({
      ok: false,
      message: "No Turbo was chosen.",
    });
  });

  it("records a connect that fails, with its error and the cleanup", async () => {
    const log = newLog();
    const device = fake.add(turboSpec());
    device.gatt.connect = async () => {
      throw new DOMException("Connection attempt failed.", "NetworkError");
    };
    expect((await pairTurbo(() => {}, log)).ok).toBe(false);
    expect(entry(log, "connect")).toMatchObject({
      ok: false,
      error: { name: "NetworkError", message: "Connection attempt failed." },
    });
    expect(events(log)).toContain("cleanup");
    expect(entry(log, "outcome")).toMatchObject({ ok: false });
  });

  it("records each retried connect attempt", async () => {
    const log = newLog();
    const device = fake.add(turboSpec());
    const connect = device.gatt.connect.bind(device.gatt);
    let attempts = 0;
    device.gatt.connect = async () => {
      if (++attempts === 1)
        throw new DOMException("GATT Server is disconnected.", "NetworkError");
      return connect();
    };
    const pairing = pairTurbo(() => {}, log);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await pairing).ok).toBe(true);
    expect(log.entries().filter((e) => e.event === "attempt")).toHaveLength(2);
    expect(
      log
        .entries()
        .filter((e) => e.event === "connect")
        .map((e) => (e.detail as { ok: boolean }).ok),
    ).toEqual([false, true]);
  });

  it("records service discovery that fails", async () => {
    const log = newLog();
    const device = fake.add(turboSpec());
    device.characteristic = () => {
      throw new Error("No such service");
    };
    expect((await pairTurbo(() => {}, log)).ok).toBe(false);
    expect(entry(log, "services")).toMatchObject({
      ok: false,
      error: { message: "No such service" },
    });
    expect(events(log)).toContain("cleanup");
  });

  it("records a refused control request and the cleanup", async () => {
    const log = newLog();
    fake.add({
      ...turboSpec(),
      answerWrite: (characteristic, request) =>
        characteristic === CONTROL_POINT
          ? Uint8Array.from([0x80, request[0] ?? 0, 0x03])
          : null,
    });
    expect((await pairTurbo(() => {}, log)).ok).toBe(false);
    expect(entry(log, "control")).toMatchObject({
      opcode: 0,
      ok: true,
      response: [0x80, 0, 3],
    });
    expect(events(log)).toContain("cleanup");
    expect(entry(log, "outcome")).toMatchObject({ ok: false });
  });

  it("records a control request that is never answered", async () => {
    const log = newLog();
    fake.add({ ...turboSpec(), answerWrite: () => null });
    const pairing = pairTurbo(() => {}, log);
    await vi.advanceTimersByTimeAsync(6000);
    await pairing;
    expect(entry(log, "control")).toMatchObject({
      ok: false,
      error: { message: "The Turbo did not answer." },
    });
    expect(events(log)).toContain("cleanup");
  });

  const sensors = [
    ["strap", heartRateStrapSpec, pairHeartRateStrap],
    ["meter", powerMeterSpec, pairPowerMeter],
  ] as const;

  it.each(sensors)("records a %s pairing", async (kind, spec, pair) => {
    const log = newLog();
    fake.add(spec());
    expect((await pair(log)).ok).toBe(true);
    expect(events(log)).toEqual([
      "chooser",
      "attempt",
      "connect",
      "services",
      "outcome",
    ]);
    expect(entry(log, "chooser")).toMatchObject({ kind });
  });

  it.each(sensors)(
    "records a %s whose notifications fail, and the cleanup",
    async (_kind, spec, pair) => {
      const log = newLog();
      const device = fake.add(spec());
      const original = device.characteristic.bind(device);
      device.characteristic = (service, id) => {
        const found = original(service, id);
        found.startNotifications = async () => {
          throw new Error("Notifications failed");
        };
        return found;
      };
      expect((await pair(log)).ok).toBe(false);
      expect(events(log)).toEqual([
        "chooser",
        "attempt",
        "connect",
        "services",
        "cleanup",
        "outcome",
      ]);
      expect(entry(log, "outcome")).toMatchObject({ ok: false });
    },
  );

  it.each(sensors)(
    "records a %s whose connect fails",
    async (_kind, spec, pair) => {
      const log = newLog();
      const device = fake.add(spec());
      device.gatt.connect = async () => {
        throw new Error("Connection attempt failed.");
      };
      expect((await pair(log)).ok).toBe(false);
      expect(entry(log, "connect")).toMatchObject({
        ok: false,
        error: { message: "Connection attempt failed." },
      });
      expect(events(log)).toContain("cleanup");
    },
  );

  it.each(sensors)(
    "records a %s chooser that finds nothing",
    async (_kind, _spec, pair) => {
      const log = newLog();
      expect((await pair(log)).ok).toBe(false);
      expect(entry(log, "chooser")).toMatchObject({ ok: false });
      expect(entry(log, "outcome")).toMatchObject({ ok: false });
    },
  );

  it("stops logging pairing steps once paired, so reconnects stay quiet", async () => {
    const log = newLog();
    const device = fake.add(turboSpec());
    await pairTurbo(() => {}, log);
    const before = log.entries().length;
    device.drop();
    await vi.advanceTimersByTimeAsync(10_000);
    device.restore();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(log.entries()).toHaveLength(before);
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

describe("pairing failure messages", () => {
  const refuseControl = (request: Uint8Array) =>
    Uint8Array.from([0x80, request[0] ?? 0, 0x03]);

  it("tells the Rider to wake a Turbo, move closer and close other apps", async () => {
    const device = fake.add(turboSpec());
    device.gatt.connect = async () => {
      throw new DOMException("Connection attempt failed.", "NetworkError");
    };
    const result = await pairTurbo(() => {});
    expect(result).toMatchObject({ ok: false });
    const message = (result as { message: string }).message;
    expect(message).toContain("Spin the cranks");
    expect(message).toContain("move closer");
    expect(message).toContain("Zwift");
    expect(message).not.toContain("Connection attempt failed");
  });

  it.each([
    ["heart-rate strap", heartRateStrapSpec, pairHeartRateStrap],
    ["power meter", powerMeterSpec, pairPowerMeter],
  ] as const)(
    "tells the Rider what to try for a %s",
    async (label, spec, pair) => {
      const device = fake.add(spec());
      device.gatt.connect = async () => {
        throw new DOMException("Connection attempt failed.", "NetworkError");
      };
      const result = await pair();
      const message = (result as { message: string }).message;
      expect(message).toContain(`Could not reach the ${label}`);
      expect(message).toContain("move closer");
      expect(message).not.toContain("Connection attempt failed");
    },
  );

  it("says another app may be controlling a Turbo that refuses control", async () => {
    fake.add({
      ...turboSpec(),
      answerWrite: (_c, request) => refuseControl(request),
    });
    const result = await pairTurbo(() => {});
    const message = (result as { message: string }).message;
    expect(message).toContain("Another app");
    expect(message).not.toContain("refused to be controlled");
  });
});

describe("the Web Bluetooth port", () => {
  it("pairs through the chooser and can then close the device it chose", async () => {
    const device = fake.add(heartRateStrapSpec());
    const port = webBluetoothPort();
    const result = await port.pair("strap");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const disconnect = vi.spyOn(device.gatt, "disconnect");
    await port.close(result.id);
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("lists the permitted devices and connects one of them", async () => {
    fake.add(turboSpec());
    const port = webBluetoothPort();
    const paired = await port.pair("turbo");
    if (!paired.ok) throw new Error(paired.message);
    const listed = await port.permitted();
    expect(listed.map((d) => d.id)).toContain(paired.id);
    expect((await port.connectTurbo(paired.id)).name).toBeTruthy();
  });

  it("answers a failed pairing with the plain message instead of throwing", async () => {
    expect(await webBluetoothPort().pair("meter")).toEqual({
      ok: false,
      message: "No power meter was chosen.",
    });
  });
});

describe("1817 plain Bluetooth wording", () => {
  it("1817-S4 pairing a Turbo without Web Bluetooth answers with the plain message", async () => {
    restore();
    restore = installFakeBluetooth(null);
    expect(await pairTurbo(() => {})).toEqual({
      ok: false,
      message:
        "Riding needs a Chromium browser, such as Chrome or Edge, on a computer or Android. This browser cannot connect to a Turbo.",
    });
  });
});
