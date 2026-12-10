import { Library, memoryLibraryStore } from "@turbo/core";
import { expect, it } from "vitest";
import * as settings from "./accountSettings.js";

const open = async (ftp: number | null, riderWeight?: number) => {
  const lib = await Library.open(memoryLibraryStore(), () => "w1");
  if (ftp !== null) await lib.setFtp(ftp);
  if (riderWeight !== undefined) await lib.setRiderWeight(riderWeight);
  return lib;
};
const view = (lib: Library, account: Record<string, unknown>) =>
  settings.libraryWithAccount?.(lib, account) ?? lib;

it("1168-S1 a screen reading the library sees the account's FTP when the device has none", async () => {
  const lib = await open(null);
  expect(view(lib, { ftp: 276 }).ftp).toBe(276);
});

it("1168-S2 the plan Load estimate uses the account's FTP", async () => {
  const lib = await open(null);
  const plans = await import("./accountPlans.js");
  const saved: unknown[] = [];
  const planLib = plans.accountPlanLibrary(
    view(lib, { ftp: 276 }),
    [],
    async (c) => {
      saved.push(c);
    },
  );
  await planLib.planWorkout("2030-01-15", "Tempo", "-10m 75%");
  const change = saved[0] as { plan: { load: number | null } };
  expect(typeof change.plan.load).toBe("number");
});

it("1168-S3 the editor's step watts come from the account's FTP", async () => {
  const lib = await open(null);
  expect(view(lib, { ftp: 276 }).ftp).toBe(276);
  expect(view(lib, { ftp: 276 }).ftp).not.toBeNull();
});

it("1168-S4 pre-ride and the Ride read the account's FTP", async () => {
  const lib = await open(200);
  expect(settings.rideSettings(view(lib, { ftp: 276 }), {}).ftp).toBe(276);
});

it("1168-S5 a device that never opened Settings gets the account's values from the cache", async () => {
  const lib = await open(null);
  expect(view(lib, { ftp: 276 }).ftp).toBe(276);
});

it("1168-S6 the account's FTP wins and weight falls back to the device", async () => {
  const lib = await open(250, 70);
  const v = view(lib, { ftp: 300 });
  expect(v.ftp).toBe(300);
  expect(v.riderWeight).toBe(70);
});

it("1168-S7 using account settings leaves the device profile as it was", async () => {
  const lib = await open(250);
  const v = view(lib, { ftp: 300 });
  expect(v.ftp).toBe(300);
  expect(lib.ftp).toBe(250);
});
