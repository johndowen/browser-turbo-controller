import { describe, expect, it } from "vitest";
import {
  connectFtmsTurbo,
  connectHeartRateStrap,
  type Device,
  type FtmsLink,
  type SensorLink,
} from "./index.js";

const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

const success = (request: Uint8Array) =>
  Uint8Array.from([0x80, request[0] ?? 0, 0x01]);

const never = () => new Promise<void>(() => {});

interface Dropper {
  drop(): void;
  attempts(): number;
}

function sensorWorld(): { link: SensorLink; world: Dropper } {
  let gone = () => {};
  let attempts = 0;
  return {
    link: {
      name: "Strap",
      subscribe: async () => {},
      onDisconnect: (listener) => {
        gone = listener;
      },
      reconnect: async () => {
        attempts++;
        return false;
      },
      disconnect: () => {},
    },
    world: { drop: () => gone(), attempts: () => attempts },
  };
}

function ftmsWorld(): { link: FtmsLink; world: Dropper } {
  let gone = () => {};
  let attempts = 0;
  return {
    link: {
      name: "Turbo",
      subscribeBikeData: async () => {},
      writeControlPoint: async (r) => success(r),
      onDisconnect: (listener) => {
        gone = listener;
      },
      reconnect: async () => {
        attempts++;
        return false;
      },
      disconnect: () => {},
    },
    world: { drop: () => gone(), attempts: () => attempts },
  };
}

const kinds = [
  {
    name: "strap",
    make: async () => {
      const { link, world } = sensorWorld();
      const device: Device = await connectHeartRateStrap(link, {
        wait: never,
        maxReconnectAttempts: 2,
      });
      return { device, world };
    },
  },
  {
    name: "turbo",
    make: async () => {
      const { link, world } = ftmsWorld();
      const device: Device = await connectFtmsTurbo(link, {
        wait: never,
        maxReconnectAttempts: 2,
      });
      return { device, world };
    },
  },
] as const;

describe("1334-S3 a link reports retrying and retries at once on request", () => {
  it.each(kinds)("1334-S3 $name", async ({ make }) => {
    const { device, world } = await make();
    const seen: boolean[] = [];
    const stop = device.onRetryingChange?.((r) => seen.push(r));
    expect(device.retrying).toBe(false);
    world.drop();
    await flush();
    expect(device.retrying).toBe(true);
    expect(world.attempts()).toBe(1);
    device.retryNow?.();
    await flush();
    expect(world.attempts()).toBe(2);
    device.retryNow?.();
    await flush();
    expect(device.retrying).toBe(false);
    expect(seen).toEqual([true, false]);
    stop?.();
    world.drop();
    await flush();
    expect(seen).toEqual([true, false]);
  });
});
