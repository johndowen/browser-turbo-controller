import { describe, expect, it } from "vitest";
import { connectFtmsTurbo, type FtmsLink } from "./ftms.js";

const turns = async (n: number) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};

function fakeLink(
  reconnect: (call: number, drop: () => void) => Promise<boolean>,
) {
  let drop: () => void = () => {};
  const writes: number[] = [];
  let calls = 0;
  const link: FtmsLink = {
    name: "Fake",
    subscribeBikeData: async () => {},
    writeControlPoint: async (r) => {
      const op = r[0] ?? 0;
      writes.push(op);
      return Uint8Array.from([0x80, op, 0x01]);
    },
    onDisconnect: (l) => {
      drop = l;
    },
    reconnect: () => reconnect(++calls, () => drop()),
    disconnect: () => {},
  };
  return { link, writes, drop: () => drop(), calls: () => calls };
}

describe("2396 reconnect", () => {
  it("2396-S1 keeps trying until the Turbo is back, again after each drop, and stops on close", async () => {
    const f = fakeLink(async (n) => n > 40);
    const turbo = await connectFtmsTurbo(f.link, { wait: async () => {} });
    const seen: boolean[] = [];
    turbo.onConnectionChange((c) => seen.push(c));
    f.drop();
    await turns(2000);
    expect(f.calls()).toBe(41);
    expect(turbo.connected).toBe(true);
    expect(seen).toEqual([false, true]);
    f.drop();
    await turns(2000);
    expect(f.calls()).toBe(42);
    expect(seen).toEqual([false, true, false, true]);
    turbo.close();
    f.drop();
    await turns(2000);
    expect(f.calls()).toBe(42);
  });

  it("2396-S2 a try that never answers is given up and tried again", async () => {
    const f = fakeLink((n) =>
      n === 1 ? new Promise<boolean>(() => {}) : Promise.resolve(true),
    );
    const turbo = await connectFtmsTurbo(f.link, { wait: async () => {} });
    f.drop();
    await turns(2000);
    expect(f.calls()).toBe(2);
    expect(turbo.connected).toBe(true);
  });

  it("2396-S3 a drop during a try does not take control twice", async () => {
    const f = fakeLink(async (n, drop) => {
      if (n === 1) {
        drop();
        return false;
      }
      return true;
    });
    const turbo = await connectFtmsTurbo(f.link, { wait: async () => {} });
    f.writes.length = 0;
    f.drop();
    await turns(2000);
    expect(f.calls()).toBe(2);
    expect(turbo.connected).toBe(true);
    expect(f.writes).toEqual([0x00, 0x07]);
  });
});
