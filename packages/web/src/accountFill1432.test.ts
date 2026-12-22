import { gzipSync } from "node:zlib";
import { QueryClient } from "@tanstack/react-query";
import { handleRideRecords } from "server/api/_lib/rideRecords.js";
import {
  noPowerResult,
  type RideResult,
  type RideResultsDb,
} from "server/api/_lib/rideResults.js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => ({
  useState: (v: unknown) => [v, () => {}],
  useRef: (v: unknown) => ({ current: v }),
  useEffect: (fn: () => void) => {
    fn();
  },
}));

const { useAccountFill } = await import("./accountFill.js");

afterEach(() => vi.unstubAllGlobals());

describe("1432 a Ride without a recording FTP", () => {
  it("1432-S4 triggers a fill on load when it is the only incomplete Ride", async () => {
    const held = new Map<string, RideResult>();
    const results: RideResultsDb = {
      listResults: async () => [...held.values()],
      hasResult: async (_u, id) => held.has(id),
      putResult: async (_u, r) => {
        held.set(r.id, r);
      },
      removeResult: async (_u, id) => {
        held.delete(id);
      },
    };
    const line = JSON.stringify({ type: "start", at: 1 });
    const blob = gzipSync(JSON.stringify([line]));
    await results.putResult("u1", {
      ...noPowerResult("a", 1, false, [line]),
      drift: { ftp: null, samples: [], efforts: [] },
    });
    const record = {
      seq: 1,
      id: "a",
      startedAt: 1,
      durationSeconds: 60,
      load: 1,
      source: "recorded",
      name: "a",
      summary: null,
      version: 1,
      deleted: false,
      pointer: "u1/a",
    };
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify(["a"]),
      setItem: () => {},
    });
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
      const u = String(url);
      calls.push(`${init?.method ?? "GET"} ${u}`);
      const query = Object.fromEntries(new URL(u, "http://x").searchParams);
      const r = await handleRideRecords(
        {
          method: init?.method ?? "GET",
          authorization: "Bearer t",
          query,
          body: undefined,
          now: 2,
        },
        {
          auth: { verify: async () => ({ userId: "u1" }) },
          db: {
            listRecords: async () => [record],
            getRecord: async () => record,
            putRecord: async () => undefined,
          },
          blobs: {
            put: async () => undefined,
            get: async () => blob,
            list: async () => [],
            remove: async () => undefined,
          },
          results,
          settings: {
            allSettings: async () => ({ ftp: { value: 276, at: 0 } }),
            putSetting: async () => undefined,
          },
        },
      );
      return Response.json(r.body, { status: r.status });
    });
    useAccountFill(async () => "t", ["a"]);
    await new Promise((r) => setImmediate(r));
    expect(
      calls.some((c) => c.startsWith("POST ") && c.includes("fill=1")),
    ).toBe(true);
  });
});

describe("1700 a finished fill marks the shared answers out of date", () => {
  it("1700-S1 the Fitness and Workouts screens read the shared loaders", async () => {
    const { readFileSync } = await import("node:fs");
    const fitness = readFileSync(
      new URL("./AccountFitness.tsx", import.meta.url),
      "utf8",
    );
    const workouts = readFileSync(
      new URL("./AccountWorkouts.tsx", import.meta.url),
      "utf8",
    );
    for (const src of [fitness, workouts])
      for (const n of [
        "fetchAccountRideBests",
        "fetchAccountBests",
        "fetchAccountBands",
        "fetchAccountDurability",
      ])
        expect(src).not.toContain(n);
    for (const n of [
      "rideBestsLoader(",
      "accountBestsLoader(",
      "accountBandsLoader(",
      "durabilityLoader(",
    ])
      expect(fitness).toContain(n);
    expect(workouts).toContain("rideBestsLoader(");
  });

  it("1700-S2 marks the four answers out of date", async () => {
    const { QueryClient } = await import("@tanstack/react-query");
    const client = new QueryClient();
    const keys = ["rideBests", "accountBests", "accountBands", "durability"];
    for (const k of keys) client.setQueryData([k], []);
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
      const u = String(url);
      const body = init?.method === "POST" ? { filled: 0 } : { incomplete: 1 };
      expect(u).toContain("records-rides");
      return new Response(JSON.stringify(body), { status: 200 });
    });
    useAccountFill(async () => "t", ["a"], client);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    for (const k of keys)
      expect(client.getQueryState([k])?.isInvalidated).toBe(true);
  });
});

describe("1702 the fill check reads the cached incomplete answer", () => {
  it("1702-S3 a cached 0 makes no network call", async () => {
    const client = new QueryClient();
    client.setQueryData(["incomplete"], 0);
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify(["a"]),
      setItem: () => {},
    });
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ incomplete: 0 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    useAccountFill(async () => "t", ["a"], client);
    for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });
});
