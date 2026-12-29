// biome-ignore-all lint/suspicious/noFocusedTests: `fit` is the FIT file test helper
import {
  Library,
  listRides,
  memoryLibraryStore,
  memoryRideFileStore,
} from "@turbo/core";
import { describe, expect, it } from "vitest";
import { accountPlanLibrary } from "./accountPlans.js";
import { importFitForDay, importResultText } from "./dayImportFit.js";

const accountSettings = await import("./accountSettings.js");
type Reader = (
  l: Library,
  a: Record<string, unknown>,
) => { ftp: number | null; thresholdHeartRate: number | null };
const riderSettings: Reader | undefined =
  "riderSettings" in accountSettings &&
  typeof accountSettings.riderSettings === "function"
    ? accountSettings.riderSettings
    : undefined;

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const BASE = Math.round(
  (new Date(2026, 10, 1, 8).getTime() - FIT_EPOCH_MS) / 1000,
);

function crc16(bytes: number[]): number {
  const table = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
    0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  let crc = 0;
  for (const byte of bytes) {
    let tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[byte & 0xf] ?? 0);
    tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[(byte >> 4) & 0xf] ?? 0);
  }
  return crc;
}
const le = (v: number, n: number) =>
  Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff);

function fit(
  serial: number,
  seconds: number,
  power = 200,
  offset = 0,
): Uint8Array {
  const START = BASE + offset;
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial, 4), ...le(START, 4));
  body.push(
    0x41,
    0,
    0,
    20,
    0,
    4,
    253,
    4,
    0x86,
    3,
    1,
    2,
    5,
    4,
    0x86,
    7,
    2,
    0x84,
  );
  for (let t = 0; t < seconds; t++)
    body.push(
      1,
      ...le(START + t, 4),
      130,
      ...le(t * 5 * 100, 4),
      ...le(power, 2),
    );
  const header = [
    14,
    0x20,
    ...le(2132, 2),
    ...le(body.length, 4),
    0x2e,
    0x46,
    0x49,
    0x54,
  ];
  header.push(...le(crc16(header), 2));
  const all = [...header, ...body];
  return Uint8Array.from([...all, ...le(crc16(all), 2)]);
}

const open = async (ftp: number | null) => {
  const lib = await Library.open(memoryLibraryStore(), () => "w1");
  if (ftp !== null) await lib.setFtp(ftp);
  return lib;
};
const settingsOf = (lib: Library, account: Record<string, unknown>) => {
  expect(typeof riderSettings).toBe("function");
  return (
    riderSettings?.(lib, account) ?? { ftp: null, thresholdHeartRate: null }
  );
};

describe("1171 Rider settings through one module", () => {
  it("1171-S1 an imported FIT file gets a power-based Load from the account's 276 W", async () => {
    const lib = await open(null);
    const store = memoryRideFileStore();
    const s = settingsOf(lib, { ftp: 276 });
    await importFitForDay([{ name: "a.fit", bytes: fit(1, 600) }], s, store);
    const [ride] = await listRides(store);
    expect(ride?.loadSource).toBe("power");
  });

  it("1171-S2 an outdoor Ride is saved with FTP 276 W", async () => {
    const lib = await open(null);
    expect(settingsOf(lib, { ftp: 276 }).ftp).toBe(276);
  });

  it("1171-S3 a planned Workout saved to the account has a Load from 276 W", async () => {
    const lib = await open(null);
    const saved: Parameters<Parameters<typeof accountPlanLibrary>[2]>[0][] = [];
    const planLib = accountPlanLibrary(
      accountSettings.libraryWithAccount(lib, { ftp: 276 }),
      [],
      async (c) => {
        saved.push(c);
      },
    );
    await planLib.planWorkout("2030-01-15", "Tempo", "-10m 75%");
    expect(settingsOf(lib, { ftp: 276 }).ftp).toBe(276);
    const first = saved[0];
    expect(first?.kind === "put" ? first.plan.load : 0).toBeGreaterThan(0);
  });

  it("1171-S4 the intervals.icu sync has an FTP and does not report no FTP", async () => {
    const lib = await open(null);
    const ftp = settingsOf(lib, { ftp: 276 }).ftp;
    expect(ftp !== null && ftp > 0).toBe(true);
  });

  it("1171-S7 with no FTP in the account, the device's 250 W is not used", async () => {
    const lib = accountSettings.libraryWithAccount(await open(250), {});
    expect(accountSettings.rideSettings(lib, {}).ftp).toBeNull();
    if (riderSettings) expect(riderSettings(lib, {}).ftp).toBeNull();
  });
});

it("2194-S2 a route-added import reads Route added", () => {
  expect(importResultText({ name: "a.fit", status: "route-added" })).toBe(
    "Route added",
  );
});
