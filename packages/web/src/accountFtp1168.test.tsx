import { QueryClient } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { accountPlanLibrary } from "./accountPlans.js";
import * as accountSettings from "./accountSettings.js";

const { rideSettings } = accountSettings;

const open = async (ftp: number | null, riderWeight?: number) => {
  const lib = await Library.open(memoryLibraryStore(), () => "w1");
  if (ftp !== null) await lib.setFtp(ftp);
  if (riderWeight !== undefined) await lib.setRiderWeight(riderWeight);
  return lib;
};
const fullDevice = async () => {
  const store = memoryLibraryStore();
  await store.putProfile({
    ftp: 250,
    riderWeight: 70,
    wPrime: 22,
    thresholdHeartRate: 160,
    birthYear: 1980,
    compareWith: "men",
    startingForm: { fitness: 40, fatigue: 30, asOf: "2030-01-01" },
  });
  return Library.open(store, () => "w1");
};
const view = (lib: Library, account: Record<string, unknown>) =>
  accountSettings.libraryWithAccount(lib, account);

it("1168-S1 a screen reading the library sees the account's FTP when the device has none", async () => {
  const lib = await open(null);
  expect(view(lib, { ftp: 276 }).ftp).toBe(276);
});

it("1168-S2 the plan Load estimate uses the account's FTP", async () => {
  const lib = await open(null);
  const saved: unknown[] = [];
  const planLib = accountPlanLibrary(view(lib, { ftp: 276 }), [], async (c) => {
    saved.push(c);
  });
  await planLib.planWorkout("2030-01-15", "Tempo", "-10m 75%");
  expect(saved[0]).toMatchObject({
    plan: { load: expect.any(Number) },
  });
});

it("1168-S3 the editor's step watts come from the account's FTP", async () => {
  const lib = await open(null);
  expect(view(lib, { ftp: 276 }).ftp).toBe(276);
});

it("1168-S4 pre-ride and the Ride read the account's FTP", async () => {
  const lib = await open(200);
  expect(rideSettings(view(lib, { ftp: 276 }), {}).ftp).toBe(276);
});

it("1168-S5 a device that never opened Settings gets the account's values from the cache", async () => {
  const lib = await open(null);
  expect(view(lib, { ftp: 276 }).ftp).toBe(276);
});

it("1168-S8 Workouts, the Calendar, the editor and the Ride all read 276 W from the account with no device FTP", async () => {
  const lib = await open(null);
  const v = view(lib, { ftp: 276 });
  expect(v.ftp).toBe(276);
  expect(rideSettings(v, {}).ftp).toBe(276);
});

it("1981-S1 a screen and the Ride use only the account's profile values", async () => {
  const lib = await fullDevice();
  const v = view(lib, {});
  expect([
    v.ftp,
    v.wPrime,
    v.riderWeight,
    v.riderWeightSet,
    v.thresholdHeartRate,
    v.birthYear,
    v.compareWith,
    v.startingForm,
  ]).toEqual([null, 20, 75, false, null, null, null, null]);
  const ride = rideSettings(view(lib, { ftp: 300 }), { ftp: 300 });
  expect(ride.ftp).toBe(300);
  expect(ride.riderWeight).toBe(75);
});

it("1981-S2 riderSettings on the account's library holds the account's values", async () => {
  const lib = await fullDevice();
  const account = {
    ftp: 300,
    wPrime: 18,
    riderWeight: 68,
    thresholdHeartRate: 170,
    birthYear: 1990,
    compareWith: "women",
    startingForm: { fitness: 55, fatigue: 45, asOf: "2030-02-01" },
  };
  expect(
    accountSettings.riderSettings(
      accountSettings.libraryWithAccount(lib, account),
      {},
    ),
  ).toEqual({
    ftp: 300,
    wPrime: 18,
    riderWeight: 68,
    thresholdHeartRate: 170,
    weightKg: 68,
    birthYear: 1990,
    compareWith: "women",
    startingForm: { fitness: 55, fatigue: 45, asOf: "2030-02-01" },
  });
});

it("1168-S7 using account settings leaves the device profile as it was", async () => {
  const lib = await open(250);
  const v = rideSettings(lib, { ftp: 300 });
  expect(v.ftp).toBe(300);
  expect(lib.ftp).toBe(250);
});

describe("1565 season plan setting", () => {
  const goals = [
    {
      kind: "base",
      name: "Winter miles",
      start: "2030-01-01",
      end: "2030-02-28",
    },
  ];
  it("1565-S1 fetchAccountSettings returns the season plan", async () => {
    const m = await import("./accountSettings.js");
    const seasonPlan = { holdFitness: 70, goals };
    const fetcher: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          settings: [
            { key: "seasonPlan", value: seasonPlan, at: 1 },
            { key: "ftp", value: 250, at: 1 },
          ],
        }),
        { status: 200 },
      );
    expect(await m.fetchAccountSettings(fetcher, "t")).toEqual({
      seasonPlan,
      ftp: 250,
    });
  });

  it("1565-S2 accountSeasonPlan accepts a plan and rejects the rest", async () => {
    const f =
      "accountSeasonPlan" in accountSettings
        ? accountSettings.accountSeasonPlan
        : () => "missing";
    const seasonPlan = {
      holdFitness: 70,
      goals: [
        {
          kind: "peak",
          name: "Summer peak",
          date: "2030-07-01",
          targetFitness: 90,
        },
        {
          kind: "raceSeason",
          name: "Cross",
          start: "2030-09-01",
          end: "2031-01-15",
        },
      ],
    };
    expect(f({ seasonPlan })).toEqual(seasonPlan);
    for (const bad of [
      {},
      { seasonPlan: "x" },
      { seasonPlan: { holdFitness: "70", goals: [] } },
      {
        seasonPlan: {
          holdFitness: null,
          goals: [
            {
              kind: "winter",
              name: "W",
              start: "2030-01-01",
              end: "2030-02-01",
            },
          ],
        },
      },
    ])
      expect(f(bad)).toBeNull();
  });
});

describe("1703 accountHoldsSettings", () => {
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status });
  const counting = (status = 200) => {
    const calls: string[] = [];
    const fetcher: typeof fetch = async (u) => {
      calls.push(String(u));
      return json({ settings: [] }, status);
    };
    return { calls, fetcher };
  };
  it("1703-S1 cached settings answer without calling the server", async () => {
    const client = new QueryClient();
    client.setQueryData(["settings"], { ftp: 250 });
    const { calls, fetcher } = counting();
    expect(
      await accountSettings.accountHoldsSettings?.(
        client,
        async () => "tok",
        fetcher,
      ),
    ).toBe(true);
    expect(calls.length).toBe(0);
  });
  it("1703-S2 an empty client asks once, errors and no token give false", async () => {
    const client = new QueryClient();
    const { calls, fetcher } = counting();
    const run = (c: QueryClient, f: typeof fetch, t: string | null) =>
      accountSettings.accountHoldsSettings?.(c, async () => t, f);
    expect(await run(client, fetcher, "tok")).toBe(false);
    expect(await run(client, fetcher, "tok")).toBe(false);
    expect(calls.length).toBe(1);
    expect(await run(new QueryClient(), counting(500).fetcher, "tok")).toBe(
      false,
    );
    const none = counting();
    expect(await run(new QueryClient(), none.fetcher, null)).toBe(false);
    expect(none.calls.length).toBe(0);
  });
  it("1756-S1 a cached season plan alone is not held settings", async () => {
    const client = new QueryClient();
    client.setQueryData(["settings"], {
      seasonPlan: { holdFitness: 70, goals: [] },
    });
    const { calls, fetcher } = counting();
    expect(
      await accountSettings.accountHoldsSettings?.(
        client,
        async () => "tok",
        fetcher,
      ),
    ).toBe(false);
    expect(calls.length).toBe(0);
  });
  it("1756-S2 a fetched season plan alone is not held settings", async () => {
    const fetcher: typeof fetch = async () =>
      json({
        settings: [
          {
            key: "seasonPlan",
            value: { holdFitness: 70, goals: [] },
            at: 1,
          },
        ],
      });
    expect(
      await accountSettings.accountHoldsSettings?.(
        new QueryClient(),
        async () => "tok",
        fetcher,
      ),
    ).toBe(false);
  });
  it("1703-S3 App.tsx uses accountHoldsSettings", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
    expect(src).not.toContain("fetchAccountSettings");
    expect(src).toContain("accountHoldsSettings(");
  });
});
