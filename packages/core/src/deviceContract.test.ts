// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
// One contract suite, run against the simulated Turbo and the FTMS adapter.
// The FTMS adapter is driven by recorded byte fixtures over a fake link.
import { describe, expect, it } from "vitest";
import {
  connectFtmsTurbo,
  type FtmsLink,
  LOW_DEFAULT_WATTS,
  memoryRideFile,
  Ride,
  simulatedTurbo,
  type Turbo,
} from "./index.js";

interface Harness {
  turbo: Turbo;
  /** The Rider pedals at this power and cadence (power 0 means not pedalling). */
  rider(watts: number, cadence: number): Promise<void>;
  drop(): Promise<void>;
  reconnect(): Promise<void>;
  /** Target powers the Turbo has received, in order. */
  commands(): number[];
}

const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

// Recorded Indoor Bike Data notifications: flags 0x0044 (speed present, cadence, power).
// Layout: flags u16, speed u16, cadence u16 (0.5 rpm), power s16.
const fixture = (watts: number, cadence: number): Uint8Array => {
  const bytes = new Uint8Array(8);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0x0044, true);
  view.setUint16(2, 2500, true);
  view.setUint16(4, cadence * 2, true);
  view.setInt16(6, watts, true);
  return bytes;
};
const SUCCESS = (opcode: number) => Uint8Array.from([0x80, opcode, 0x01]);

async function simulatedHarness(): Promise<Harness> {
  const sim = simulatedTurbo({ cadence: 90 });
  return {
    turbo: sim,
    async rider(watts) {
      sim.setPedalling(watts > 0);
      sim.setPower(watts);
    },
    async drop() {
      sim.drop();
    },
    async reconnect() {
      sim.reconnect();
    },
    commands: () => [...sim.commands],
  };
}

async function ftmsHarness(): Promise<Harness> {
  const written: Uint8Array[] = [];
  let notify: (data: Uint8Array) => void = () => {};
  let disconnected: () => void = () => {};
  let inRange = true;
  let release: () => void = () => {};
  const link: FtmsLink = {
    name: "Fixture Turbo",
    subscribeBikeData: async (listener) => void (notify = listener),
    writeControlPoint: async (request) => {
      written.push(request);
      return SUCCESS(request[0]!);
    },
    onDisconnect: (listener) => void (disconnected = listener),
    reconnect: async () => inRange,
    disconnect: () => {},
  };
  const waiting: Promise<void>[] = [];
  const turbo = await connectFtmsTurbo(link, {
    wait: () => {
      const p = new Promise<void>((resolve) => (release = resolve));
      waiting.push(p);
      return p;
    },
  });
  return {
    turbo,
    async rider(watts, cadence) {
      notify(fixture(watts, cadence));
    },
    async drop() {
      inRange = false;
      disconnected();
      await flush();
    },
    async reconnect() {
      inRange = true;
      release();
      await flush();
    },
    // Set Target Power requests (opcode 0x05, watts as little-endian s16).
    commands: () =>
      written
        .filter((w) => w[0] === 0x05)
        .map((w) => new DataView(w.buffer).getInt16(1, true)),
  };
}

for (const [name, make] of [
  ["simulated Turbo", simulatedHarness],
  ["FTMS adapter", ftmsHarness],
] as const) {
  describe(`device port contract: ${name}`, () => {
    it("reports it is connected and has a name", async () => {
      const h = await make();
      expect(h.turbo.connected).toBe(true);
      expect(h.turbo.name.length).toBeGreaterThan(0);
    });

    it("reads power and cadence from the Turbo", async () => {
      const h = await make();
      await h.rider(180, 88);
      expect(h.turbo.reading().power).toBe(180);
      expect(h.turbo.reading().cadence).toBe(name === "FTMS adapter" ? 88 : 90);
    });

    it("sends target power commands in order", async () => {
      const h = await make();
      h.turbo.setTargetPower(150);
      h.turbo.setTargetPower(210);
      await flush();
      expect(h.commands()).toEqual([150, 210]);
    });

    it("reports a disconnect, reads nothing and drops commands while disconnected", async () => {
      const h = await make();
      const seen: boolean[] = [];
      h.turbo.onConnectionChange((c) => seen.push(c));
      await h.rider(150, 90);
      await h.drop();
      expect(h.turbo.connected).toBe(false);
      expect(seen).toEqual([false]);
      expect(h.turbo.reading().power).toBeNull();
      h.turbo.setTargetPower(300);
      await flush();
      expect(h.commands()).toEqual([]);
    });

    it("reports a return and accepts commands again", async () => {
      const h = await make();
      const seen: boolean[] = [];
      h.turbo.onConnectionChange((c) => seen.push(c));
      await h.drop();
      await h.reconnect();
      expect(h.turbo.connected).toBe(true);
      expect(seen).toEqual([false, true]);
      h.turbo.setTargetPower(120);
      await flush();
      expect(h.commands()).toEqual([120]);
    });

    it("stops telling a listener that unsubscribed", async () => {
      const h = await make();
      const seen: boolean[] = [];
      const off = h.turbo.onConnectionChange((c) => seen.push(c));
      off();
      await h.drop();
      expect(seen).toEqual([]);
    });

    it("sends the target only while riding: low default when Paused, auto-Pause on drop, no auto-Resume", async () => {
      const h = await make();
      let now = 1_700_000_000_000;
      const result = Ride.start({
        name: "T",
        text: "-5m 100%",
        ftp: 200,
        turbo: h.turbo,
        heartRateStrap: null,
        clock: { now: () => now },
        file: memoryRideFile(),
      });
      if (!result.ok) throw new Error(result.message);
      const ride = result.ride;
      await flush();
      expect(h.commands()).toEqual([LOW_DEFAULT_WATTS]);

      await h.rider(200, 90);
      ride.tick();
      await flush();
      expect(h.commands().at(-1)).toBe(200);

      ride.pause();
      await flush();
      expect(h.commands().at(-1)).toBe(LOW_DEFAULT_WATTS);

      ride.resume();
      now += 2000;
      ride.tick();
      await flush();
      await h.drop();
      expect(ride.state.phase).toBe("paused");
      expect(ride.state.pauseReason).toBe("turbo-disconnected");

      await h.reconnect();
      expect(ride.state.turbo).toBe("connected");
      expect(ride.state.phase).toBe("paused");
    });
  });
}

describe("FTMS protocol", () => {
  it("takes control and starts the Turbo when connecting, and encodes target power as little-endian watts", async () => {
    const written: number[][] = [];
    const link: FtmsLink = {
      name: "Fixture",
      subscribeBikeData: async () => {},
      writeControlPoint: async (r) => {
        written.push([...r]);
        return SUCCESS(r[0]!);
      },
      onDisconnect: () => {},
      reconnect: async () => false,
      disconnect: () => {},
    };
    const turbo = await connectFtmsTurbo(link, { wait: async () => {} });
    turbo.setTargetPower(300);
    await flush();
    expect(written).toEqual([[0x00], [0x07], [0x05, 0x2c, 0x01]]);
  });

  it("refuses a Turbo that will not give up control", async () => {
    const link: FtmsLink = {
      name: "Fixture",
      subscribeBikeData: async () => {},
      writeControlPoint: async (r) => Uint8Array.from([0x80, r[0]!, 0x04]),
      onDisconnect: () => {},
      reconnect: async () => false,
      disconnect: () => {},
    };
    await expect(
      connectFtmsTurbo(link, { wait: async () => {} }),
    ).rejects.toThrow(/refused/);
  });

  it("ignores malformed notifications and reads power when speed is absent", async () => {
    let notify: (d: Uint8Array) => void = () => {};
    const link: FtmsLink = {
      name: "Fixture",
      subscribeBikeData: async (l) => void (notify = l),
      writeControlPoint: async (r) => SUCCESS(r[0]!),
      onDisconnect: () => {},
      reconnect: async () => false,
      disconnect: () => {},
    };
    const turbo = await connectFtmsTurbo(link, { wait: async () => {} });
    notify(Uint8Array.from([0x41, 0x00, 0xfa, 0x00])); // flags 0x0041: no speed, power only (250 W)
    expect(turbo.reading().power).toBe(250);
    notify(Uint8Array.from([0x44, 0x00, 0x01])); // truncated
    expect(turbo.reading().power).toBe(250);
  });
});
