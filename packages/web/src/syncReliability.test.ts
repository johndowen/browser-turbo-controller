import {
  memoryDeviceStore,
  memoryLibraryStore,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "@turbo/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startRidesSync } from "./ridesSync.js";
import { startSettingsSync } from "./settingsSync.js";
import { getSyncStatuses, plainError } from "./syncStatus.js";
import { startPlanSync, startWorkoutSync } from "./workoutSync.js";

const browser = () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: () => {},
  });
  vi.stubGlobal("window", { addEventListener: () => {} });
};

const lateAuth = (userAfter: number, tokenAfter: number): AuthClient => {
  let userLooks = 0;
  let tokenLooks = 0;
  return {
    user: () =>
      ++userLooks > userAfter ? { id: "u1", name: null, email: null } : null,
    token: async () => (++tokenLooks > tokenAfter ? "tok" : null),
    signInWithGoogle: async () => {},
    sendEmailCode: async () => {},
    verifyEmailCode: async () => {},
    signOut: async () => {},
  };
};
const signedIn = () => lateAuth(0, 0);

const finishedLines = async () => {
  const store = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file("r1"),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
  return {
    lines: await store.read("r1"),
    info: {
      id: "r1",
      startedAt: 1_700_000_000_000,
      durationSeconds: 30,
      load: null,
      source: "power",
      name: "Sweet",
    },
  };
};

const importedRide = {
  identity: "1700000500000:file one",
  startedAt: 1_700_000_500_000,
  samples: [],
  summary: {
    durationSeconds: 600,
    elapsedSeconds: 600,
    averagePower: null,
    averageHeartRate: null,
    averageCadence: null,
    maxPower: null,
    maxHeartRate: null,
    averageSpeed: null,
    distanceMeters: null,
  },
  load: {
    load: 30,
    method: "heart rate" as const,
    ftp: null,
    thresholdHeartRate: 170,
  },
  indoor: true,
};
const imported = {
  lines: [
    JSON.stringify({
      type: "outdoor-ride",
      ts: importedRide.startedAt,
      ride: importedRide,
    }),
  ],
  info: {
    id: "imp_0123456789abcdef0123456789abcdef0123456789abcdef",
    startedAt: importedRide.startedAt,
    durationSeconds: 600,
    load: 30,
    source: "imported",
    name: "",
  },
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status });

const account = async (failFirst: "none" | "error" | "hang") => {
  const ride = await finishedLines();
  const seen = new Set<string>();
  const fetcher: typeof fetch = async (url, init) => {
    const u = String(url);
    const path = u.split("?")[0] ?? u;
    const key =
      path === "/api/records-rides" && !u.includes("id=")
        ? `${path}${seen.has(path) ? "2" : ""}`
        : path;
    if (init?.method !== "PUT" && !seen.has(key)) {
      seen.add(key);
      if (failFirst === "error") return json({}, 500);
      if (failFirst === "hang") return new Promise<Response>(() => {});
    }
    if (u.startsWith("/api/settings"))
      return json({ settings: { ftp: { value: 310, at: 5 } } });
    if (u.startsWith("/api/records-workouts"))
      return json({
        workouts: [
          {
            id: "w1",
            deleted: false,
            name: "Remote W",
            text: "Warmup\n-2m 50%",
            at: 5,
          },
        ],
      });
    if (u.startsWith("/api/plans"))
      return json({
        plans: [
          {
            id: "2026-01-02",
            deleted: false,
            name: "Remote P",
            text: "Warmup\n-2m 50%",
            load: null,
            at: 5,
          },
        ],
      });
    if (u.includes(`id=${imported.info.id}`))
      return json({ lines: imported.lines });
    if (u.includes("id=")) return json({ lines: ride.lines });
    return json({
      rides: [
        { ...ride.info, version: 1 },
        { ...imported.info, version: 1 },
      ],
    });
  };
  return fetcher;
};

const devices = (opts: {
  load: () => Promise<AuthClient>;
  fetcher: typeof fetch;
}) => {
  const lib = memoryLibraryStore();
  const rides = memoryRideFileStore();
  const common = {
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
    ...opts,
  };
  const settings = startSettingsSync({ store: lib, ...common });
  const workouts = startWorkoutSync({ store: lib, ...common });
  const plans = startPlanSync({ store: lib, ...common });
  startRidesSync({ store: rides, device: memoryDeviceStore(), ...common });
  return { lib, rides, settings, workouts, plans };
};

const arrived = async (d: ReturnType<typeof devices>) => ({
  ftp: (await d.lib.getProfile())?.ftp,
  workouts: (await d.lib.listWorkouts()).map((w) => w.name),
  plans: (await d.lib.listPlans()).map((p) => p.name),
  rides: (await d.rides.ids()).sort(),
});
const everything = {
  ftp: 310,
  workouts: ["Remote W"],
  plans: ["Remote P"],
  rides: ["outdoor:1700000500000:file one", "r1"],
};

beforeEach(() => {
  browser();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a second device whose sign-in is late", () => {
  it("receives settings, Workouts, Plans and Rides without any focus event", async () => {
    const auth = lateAuth(2, 2);
    const d = devices({
      load: async () => auth,
      fetcher: await account("none"),
    });
    await vi.advanceTimersByTimeAsync(500);
    expect((await arrived(d)).workouts).toEqual([]);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await arrived(d)).toEqual(everything);
  });

  it("stops trying while signed out, instead of retrying forever", async () => {
    const out: AuthClient = { ...signedIn(), user: () => null };
    let loads = 0;
    devices({
      load: async () => {
        loads++;
        return out;
      },
      fetcher: await account("none"),
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(vi.getTimerCount()).toBe(0);
    expect(getSyncStatuses().workouts.error).toBe(
      "You are not signed in on this device.",
    );
    expect(loads).toBeGreaterThan(0);
  });
});

describe("a server that fails or hangs on the first request", () => {
  it.each(["error", "hang"] as const)(
    "retries later and the data arrives (%s)",
    async (mode) => {
      const d = devices({
        load: async () => signedIn(),
        fetcher: await account(mode),
      });
      await vi.advanceTimersByTimeAsync(1000);
      expect((await arrived(d)).rides).toEqual([]);
      expect(getSyncStatuses().workouts.phase).not.toBe("synced");
      await vi.advanceTimersByTimeAsync(60_000);
      expect(await arrived(d)).toEqual(everything);
      expect(getSyncStatuses().workouts.phase).toBe("synced");
      expect(getSyncStatuses().rides.lastSyncedAt).not.toBeNull();
    },
  );

  it("tells the screen to redraw once Rides have arrived", async () => {
    let redraws = 0;
    const rides = memoryRideFileStore();
    startRidesSync({
      store: rides,
      device: memoryDeviceStore(),
      load: async () => signedIn(),
      fetcher: await account("none"),
      onApplied: () => {
        redraws++;
      },
      enabled: () => true,
      signInWaitMs: () => 1000,
      timeoutMs: 10_000,
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect((await rides.ids()).sort()).toEqual([
      "outdoor:1700000500000:file one",
      "r1",
    ]);
    expect(redraws).toBeGreaterThan(0);
  });

  it("says why in plain words, without a token or data", async () => {
    devices({ load: async () => signedIn(), fetcher: await account("error") });
    await vi.advanceTimersByTimeAsync(100);
    const s = getSyncStatuses();
    expect(s.workouts.phase).toBe("failed");
    expect(s.workouts.error).toBe("The server had a problem (error 500).");
    expect(JSON.stringify(s)).not.toMatch(/tok|Remote/);
    expect(
      plainError(new TypeError("Failed to fetch https://x?t=secret")),
    ).toBe("No connection to the server.");
  });
});
