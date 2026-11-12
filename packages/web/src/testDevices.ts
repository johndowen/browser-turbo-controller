import { type Devices, devices } from "@turbo/core";

/** Devices with nothing known and a browser that finds nothing. */
export const fresh = (): Devices =>
  devices({
    memory: { list: () => [], remember() {}, forget() {}, clear() {} },
    bluetooth: {
      permitted: async () => [],
      connectTurbo: async () => {
        throw new Error("no browser");
      },
      connectSensor: async () => {
        throw new Error("no browser");
      },
      pair: async () => ({ ok: false, message: "no browser" }),
      close: async () => {},
    },
    timer: { now: () => 0, every: () => () => {} },
  });
