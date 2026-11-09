import { describe, expect, it } from "vitest";
import { connectedDevices } from "./connectedDevices.js";
import { simulatedTurbo, type Turbo } from "./device.js";
import {
  type BluetoothPort,
  connectWithRetry,
  type DeviceMemory,
  deviceSearch,
  type KnownDevice,
} from "./deviceSearch.js";

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function setup(opts: {
  known?: KnownDevice[];
  storageBroken?: boolean;
  supported?: boolean;
}) {
  const stored = [...(opts.known ?? [])];
  const memory: DeviceMemory = {
    list() {
      if (opts.storageBroken) throw new Error("denied");
      return stored;
    },
    remember(_kind, device) {
      if (opts.storageBroken) throw new Error("denied");
      const i = stored.findIndex((d) => d.id === device.id);
      if (i >= 0) stored[i] = device;
      else stored.push(device);
    },
    clear() {
      stored.length = 0;
    },
  };
  const reachable = new Map<string, Turbo>();
  const permitted = new Set<string>();
  let gate: Promise<void> | null = null;
  let advertise: (id: string) => void = () => {};
  const bluetooth: BluetoothPort = {
    async permitted() {
      if (opts.supported === false) throw new Error("unsupported");
      return [...permitted].map((id) => ({ id, name: id }));
    },
    async connectTurbo(id) {
      if (gate) await gate;
      const turbo = reachable.get(id);
      if (!turbo) throw new Error("out of range");
      return turbo;
    },
    onAdvertising(listener) {
      advertise = listener;
      return () => {};
    },
  };
  let tick: () => void = () => {};
  const timer = {
    now: () => 1000,
    every(_ms: number, fn: () => void) {
      tick = fn;
      return () => {};
    },
  };
  const devices = connectedDevices();
  const search = deviceSearch({ memory, bluetooth, timer, devices });
  return {
    devices,
    search,
    stored,
    appears(id: string) {
      permitted.add(id);
      reachable.set(id, simulatedTurbo());
    },
    permitOnly(id: string) {
      permitted.add(id);
    },
    hold() {
      let release: () => void = () => {};
      gate = new Promise<void>((r) => {
        release = r;
      });
      return () => {
        gate = null;
        release();
      };
    },
    tick: () => tick(),
    advertise: (id: string) => advertise(id),
  };
}

const kickr = { id: "kickr", name: "KICKR", lastUsed: 10 };

describe("device search", () => {
  it("connects nothing when nothing is remembered", async () => {
    const t = setup({});
    t.appears("kickr");
    t.search.start();
    await settle();
    expect(t.devices.connectedKinds()).toEqual([]);
  });

  it("connects a remembered Turbo at start", async () => {
    const t = setup({ known: [kickr] });
    t.appears("kickr");
    t.search.start();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("connects a Turbo that appears later, on the timer", async () => {
    const t = setup({ known: [kickr] });
    t.search.start();
    await settle();
    expect(t.devices.state("turbo")).toBe("none");
    t.appears("kickr");
    t.tick();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("searches again when the Rider returns to the page", async () => {
    const t = setup({ known: [kickr] });
    t.search.start();
    await settle();
    t.appears("kickr");
    t.search.search();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("searches when a known device is seen advertising", async () => {
    const t = setup({ known: [kickr] });
    t.search.start();
    await settle();
    t.appears("kickr");
    t.advertise("kickr");
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("skips an unreachable device and connects the next one", async () => {
    const t = setup({
      known: [kickr, { id: "other", name: "Other", lastUsed: 5 }],
    });
    t.permitOnly("kickr");
    t.appears("other");
    t.search.start();
    await settle();
    expect(t.devices.turbo).not.toBeNull();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("keeps searching after an unreachable device", async () => {
    const t = setup({ known: [kickr] });
    t.permitOnly("kickr");
    t.search.start();
    await settle();
    expect(t.devices.state("turbo")).toBe("none");
    t.appears("kickr");
    t.tick();
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });

  it("yields nothing, without errors, when storage is unavailable", async () => {
    const t = setup({ known: [kickr], storageBroken: true });
    t.appears("kickr");
    t.search.start();
    await settle();
    expect(t.devices.connectedKinds()).toEqual([]);
  });

  it("yields nothing, without errors, when the browser cannot list devices", async () => {
    const t = setup({ known: [kickr], supported: false });
    t.search.start();
    await settle();
    expect(t.devices.connectedKinds()).toEqual([]);
  });

  it("remembers a Turbo paired by hand, tolerating broken storage", () => {
    const t = setup({});
    t.search.remember("turbo", { id: "kickr", name: "KICKR" });
    expect(t.stored).toEqual([{ id: "kickr", name: "KICKR", lastUsed: 1000 }]);
    const broken = setup({ storageBroken: true });
    expect(() =>
      broken.search.remember("turbo", { id: "x", name: "X" }),
    ).not.toThrow();
  });
});

describe("manual pair wins over automatic connection", () => {
  it("drops a late automatic result when a manual pair started mid-search, and leaves it open", async () => {
    const t = setup({ known: [kickr] });
    t.appears("kickr");
    const release = t.hold();
    t.search.start();
    await settle();
    let finish: (v: string) => void = () => {};
    const manual = t.search.manual(
      () =>
        new Promise<string>((r) => {
          finish = r;
        }),
    );
    release();
    await settle();
    expect(t.devices.state("turbo")).toBe("none");
    expect(t.devices.connectedKinds()).toEqual([]);
    finish("done");
    await manual;
  });

  it("pauses automatic attempts during the manual pair and resumes after", async () => {
    const t = setup({ known: [kickr] });
    t.appears("kickr");
    let finish: () => void = () => {};
    const manual = t.search.manual(
      () =>
        new Promise<void>((r) => {
          finish = r;
        }),
    );
    t.search.start();
    t.tick();
    await settle();
    expect(t.devices.state("turbo")).toBe("none");
    finish();
    await manual;
    await settle();
    expect(t.devices.state("turbo")).toBe("connected");
  });
});

describe("retrying a dropped connect", () => {
  const dropped = () => new Error("GATT Server is disconnected.");
  const noWait = async () => {};

  it("retries a drop up to three times, then succeeds", async () => {
    let calls = 0;
    const result = await connectWithRetry(async () => {
      if (++calls <= 3) throw dropped();
      return "ok";
    }, noWait);
    expect(result).toBe("ok");
  });

  it("fails after three retries of a drop", async () => {
    let calls = 0;
    await expect(
      connectWithRetry(async () => {
        calls++;
        throw dropped();
      }, noWait),
    ).rejects.toThrow("GATT Server is disconnected");
    expect(calls).toBe(4);
  });

  it("waits half a second between retries", async () => {
    const waits: number[] = [];
    let calls = 0;
    await connectWithRetry(
      async () => {
        if (++calls < 3) throw dropped();
      },
      async (ms) => void waits.push(ms),
    );
    expect(waits).toEqual([500, 500]);
  });

  it("does not retry an unrelated error", async () => {
    let calls = 0;
    await expect(
      connectWithRetry(async () => {
        calls++;
        throw new Error("Turbo refused");
      }, noWait),
    ).rejects.toThrow("Turbo refused");
    expect(calls).toBe(1);
  });
});
