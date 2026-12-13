import { describe, expect, it } from "vitest";

const core = await import("./ftpRetest.js").catch(() => undefined);
const steady = (w: number, seconds: number) => Array(seconds).fill(w);

describe("1318-S1 an FTP test proposes a new FTP", () => {
  it("1318-S1 8, 12 and 20 minutes at 300 W give 270, 276 and 285 W", () => {
    expect(core?.proposeFtpFromTest(8, steady(300, 480))).toBe(270);
    expect(core?.proposeFtpFromTest(12, steady(300, 720))).toBe(276);
    expect(core?.proposeFtpFromTest(20, steady(300, 1200))).toBe(285);
  });
  it("1318-S1 8 minutes at 301 W rounds 270.9 to 271 W", () => {
    expect(core?.proposeFtpFromTest(8, steady(301, 480))).toBe(271);
  });
  it("1318-S1 a Ride that ends at 7 of 8 minutes proposes nothing", () => {
    expect(core).toBeDefined();
    expect(core?.proposeFtpFromTest(8, steady(300, 420))).toBeNull();
  });
});
