import { readFileSync } from "node:fs";
import { hydrate, type QueryClient } from "@tanstack/react-query";
import type { RideSummary } from "@turbo/core";
import { describe, expect, it } from "vitest";
import * as answers from "./accountAnswers.js";
import {
  accountBandsLoader,
  accountBestsLoader,
  createAnswerClient,
  durabilityLoader,
  incompleteLoader,
  refreshAnswers,
  rideBestsLoader,
  staleRideAnswers,
} from "./accountAnswers.js";
import { persistedAnswers } from "./accountCache.js";
import * as fitness from "./accountFitness.js";
import { buildServiceWorker } from "./serviceWorker.js";
import { WHATS_NEW } from "./whatsNew.js";

const now = () => new Date(2026, 11, 22, 12).getTime();
const ride = (id: string, day: string) => ({
  id,
  name: id,
  startedAt: new Date(`${day}T12:00:00`).getTime(),
  durationSeconds: 3600,
  load: 50,
});
const summaries = (): RideSummary[] => [
  {
    id: "A",
    name: "A",
    startedAt: ride("A", "2026-12-10").startedAt,
    durationSeconds: 3600,
    load: 50,
    plannedLoad: null,
    loadSource: "power",
    outdoor: false,
    averagePower: null,
    averageHeartRate: null,
    distanceMeters: null,
    powerGraph: [],
  },
  {
    id: "B",
    name: "B",
    startedAt: ride("B", "2026-12-20").startedAt,
    durationSeconds: 3600,
    load: 50,
    plannedLoad: null,
    loadSource: "power",
    outdoor: false,
    averagePower: null,
    averageHeartRate: null,
    distanceMeters: null,
    powerGraph: [],
  },
];
const run = async (
  hold: boolean,
  prep: (c: ReturnType<typeof createAnswerClient>) => void,
  answer: unknown[],
) => {
  const urls: string[] = [];
  const fetcher: typeof fetch = async (u) => {
    urls.push(String(u));
    return new Response(JSON.stringify({ rides: answer }));
  };
  const client = createAnswerClient(async () => "tok", fetcher);
  if (hold) client.setQueryData(["fitnessRides"], summaries());
  prep(client);
  const q = fitness.fitnessRidesQuery?.(
    client,
    async () => "tok",
    fetcher,
    now,
  );
  const result = (await q?.queryFn()) ?? [];
  return { urls, ids: result.map((r) => r.id) };
};

describe("1663 fitnessRidesQuery", () => {
  it("1663-S1 asks the whole history when nothing is held", async () => {
    const r = await run(false, () => {}, [ride("A", "2026-12-10")]);
    expect(r.urls).toHaveLength(1);
    expect(
      r.urls[0]?.startsWith("/api/calendar?from=2016-12-24&to=2026-12-22&tz="),
    ).toBe(true);
    expect(r.ids).toEqual(["A"]);
  });
  it("1721-S1 holding Rides still asks the whole history", async () => {
    const r = await run(true, () => {}, [
      ride("B", "2026-12-20"),
      ride("C", "2026-12-21"),
    ]);
    expect(r.urls).toHaveLength(1);
    expect(
      r.urls[0]?.startsWith("/api/calendar?from=2016-12-24&to=2026-12-22&tz="),
    ).toBe(true);
    expect(r.ids).toEqual(["B", "C"]);
  });
  it("1663-S3 asks the whole history after a full refresh", async () => {
    const r = await run(true, (c) => refreshAnswers(c), [
      ride("B", "2026-12-20"),
    ]);
    expect(r.urls).toHaveLength(1);
    expect(
      r.urls[0]?.startsWith("/api/calendar?from=2016-12-24&to=2026-12-22&tz="),
    ).toBe(true);
    expect(r.ids).toEqual(["B"]);
  });
  it("1721-S2 a refresh from a day still asks the whole history", async () => {
    const r = await run(true, (c) => refreshAnswers(c, "2026-12-05"), [
      ride("B", "2026-12-20"),
      ride("C", "2026-12-21"),
    ]);
    const cal = r.urls.filter((u) => u.startsWith("/api/calendar"));
    expect(cal.length).toBeGreaterThan(0);
    expect(
      cal.every((u) =>
        u.startsWith("/api/calendar?from=2016-12-24&to=2026-12-22&tz="),
      ),
    ).toBe(true);
    expect(r.ids).toEqual(["B", "C"]);
  });
  it("1721-S3 the module has no ride delta flags", () => {
    expect("ridesFullNext" in fitness).toBe(false);
    expect("ridesFromDayNext" in fitness).toBe(false);
  });
});

describe("1693 Ride bests are one cached answer", () => {
  const token = async () => "t";
  const R1 = { id: "R1" };
  const R2 = { id: "R2" };
  const setup = (status = 200) => {
    const state = { calls: 0, rides: [R1] as unknown[] };
    const fetcher: typeof fetch = async () => {
      state.calls += 1;
      return new Response(JSON.stringify({ rides: state.rides }), { status });
    };
    const client = createAnswerClient(token, fetcher);
    return { state, fetcher, client };
  };
  const call = (client: QueryClient, fetcher: typeof fetch) =>
    rideBestsLoader(client, token, fetcher)();

  it("1693-S1 three loader calls fetch once", async () => {
    const { state, fetcher, client } = setup();
    const out = [];
    for (let i = 0; i < 3; i++) out.push(await call(client, fetcher));
    expect(out).toEqual([[R1], [R1], [R1]]);
    expect(state.calls).toBe(1);
  });

  it("1693-S2 refreshing asks again, a quiet first sync does not", async () => {
    const a = setup();
    await call(a.client, a.fetcher);
    refreshAnswers(a.client, "2026-12-20");
    a.state.rides = [R2];
    expect(await call(a.client, a.fetcher)).toEqual([R2]);
    expect(a.state.calls).toBe(2);
    const b = setup();
    await call(b.client, b.fetcher);
    refreshAnswers(b.client, null);
    expect(await call(b.client, b.fetcher)).toEqual([R1]);
    expect(b.state.calls).toBe(1);
  });

  it("1693-S3 a hydrated client does not ask again", async () => {
    const a = setup();
    await call(a.client, a.fetcher);
    const second = createAnswerClient(token, a.fetcher);
    hydrate(second, persistedAnswers(a.client).clientState);
    expect(await call(second, a.fetcher)).toEqual([R1]);
    expect(a.state.calls).toBe(1);
  });

  it("1693-S4 a failed answer is never kept", async () => {
    const a = setup(500);
    const first = await call(a.client, a.fetcher);
    const second = await call(a.client, a.fetcher);
    expect([first, second]).toEqual([null, null]);
    expect(a.state.calls).toBe(2);
  });
});

describe("1697 shared answers", () => {
  const token = async () => "t";
  const B1 = { id: "B1" };
  const setup = (bestsStatus = 200) => {
    const counts: Record<string, number> = {};
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      counts[url] = (counts[url] ?? 0) + 1;
      if (url.includes("?bests=1"))
        return new Response(JSON.stringify({ bests: [B1], uncounted: 2 }), {
          status: bestsStatus,
        });
      return new Response(JSON.stringify({ rides: [{ id: url }] }));
    };
    const client = createAnswerClient(token, fetcher);
    const loaders = (
      c: QueryClient,
    ): [
      () => Promise<unknown>,
      () => Promise<unknown>,
      () => Promise<unknown>,
      () => Promise<unknown>,
    ] => [
      accountBestsLoader(c, token, fetcher),
      accountBandsLoader(c, token, fetcher),
      durabilityLoader(c, token, fetcher),
      rideBestsLoader(c, token, fetcher),
    ];
    return { counts, fetcher, client, loaders };
  };
  const urls = [
    "/api/records-rides?bests=1",
    "/api/records-rides?bands=1",
    "/api/records-rides?durability=1",
    "/api/records-rides?rideBests=1",
  ] as const;

  it("1697-S1 three bests calls fetch once, also from a hydrated client", async () => {
    const a = setup();
    const out = [];
    const load = accountBestsLoader(a.client, token, a.fetcher);
    for (let i = 0; i < 3; i++) out.push(await load());
    expect(out).toEqual(Array(3).fill({ bests: [B1], uncounted: 2 }));
    expect(a.counts[urls[0]]).toBe(1);
    const second = createAnswerClient(token, a.fetcher);
    hydrate(second, persistedAnswers(a.client).clientState);
    expect(await accountBestsLoader(second, token, a.fetcher)()).toEqual({
      bests: [B1],
      uncounted: 2,
    });
    expect(a.counts[urls[0]]).toBe(1);
  });

  it("1697-S2 bands and durability are fetched once each", async () => {
    const a = setup();
    const [, bands, dur] = a.loaders(a.client);
    for (let i = 0; i < 3; i++) {
      expect(await bands()).toEqual([{ id: urls[1] }]);
      expect(await dur()).toEqual([{ id: urls[2] }]);
    }
    expect(a.counts[urls[1]]).toBe(1);
    expect(a.counts[urls[2]]).toBe(1);
  });

  it("1697-S3 refreshing asks again, a quiet first sync does not", async () => {
    const a = setup();
    for (const l of a.loaders(a.client)) await l();
    refreshAnswers(a.client, "2026-12-20");
    for (const l of a.loaders(a.client)) await l();
    expect(urls.map((u) => a.counts[u])).toEqual([2, 2, 2, 2]);
    const b = setup();
    for (const l of b.loaders(b.client)) await l();
    refreshAnswers(b.client, null);
    for (const l of b.loaders(b.client)) await l();
    expect(urls.map((u) => b.counts[u])).toEqual([1, 1, 1, 1]);
  });

  it("1697-S4 a finished fill asks again and a failed answer is never kept", async () => {
    const a = setup();
    for (const l of a.loaders(a.client)) await l();
    staleRideAnswers(a.client);
    for (const l of a.loaders(a.client)) await l();
    expect(urls.map((u) => a.counts[u])).toEqual([2, 2, 2, 2]);
    const f = setup(500);
    const load = accountBestsLoader(f.client, token, f.fetcher);
    expect([await load(), await load()]).toEqual([null, null]);
    expect(f.counts[urls[0]]).toBe(2);
  });
});

describe("1702 the incomplete-Ride check is one cached answer", () => {
  const tok = async () => "tok";
  const setup = (status = 200) => {
    const state = { calls: 0 };
    const fetcher: typeof fetch = async () => {
      state.calls += 1;
      return new Response(JSON.stringify({ incomplete: 3 }), { status });
    };
    return { state, fetcher, client: createAnswerClient(tok, fetcher) };
  };

  it("1702-S1 three calls fetch once and a failed answer is never kept", async () => {
    const a = setup();
    const load = incompleteLoader(a.client, tok, a.fetcher);
    expect([await load(), await load(), await load()]).toEqual([3, 3, 3]);
    expect(a.state.calls).toBe(1);
    const f = setup(500);
    const bad = incompleteLoader(f.client, tok, f.fetcher);
    expect([await bad(), await bad()]).toEqual([null, null]);
    expect(f.state.calls).toBe(2);
  });

  it("1702-S2 a finished fill asks again", async () => {
    const a = setup();
    const load = incompleteLoader(a.client, tok, a.fetcher);
    await load();
    staleRideAnswers(a.client);
    await load();
    expect(a.state.calls).toBe(2);
  });
});

describe("1711 one cache for opened Rides", () => {
  const reply = (status: number, body: unknown) => {
    const state = { calls: 0 };
    const fetcher = async () => {
      state.calls += 1;
      return new Response(JSON.stringify(body), { status });
    };
    return { state, fetcher };
  };
  const run = async (
    makeLoader:
      | typeof answers.storedRideLoader
      | typeof answers.accountRideLoader,
    id: string,
    status: number,
    body: unknown,
  ) => {
    const { state, fetcher } = reply(status, body);
    const client = createAnswerClient(async () => "t", fetcher);
    const load = makeLoader(client, async () => "t", fetcher);
    const out = [await load(id), await load(id)];
    return { out, calls: state.calls, client };
  };

  it("1711-S1 a stored Ride is fetched once and a failure is not kept", async () => {
    const ok = await run(answers.storedRideLoader, "s", 200, {
      lines: ["a", "b"],
    });
    expect(ok.out).toEqual([
      ["a", "b"],
      ["a", "b"],
    ]);
    expect(ok.calls).toBe(1);
    expect(ok.client.getQueryData(["storedRide", "s"])).toEqual(["a", "b"]);
    const bad = await run(answers.storedRideLoader, "s", 500, {});
    expect(bad.out).toEqual([null, null]);
    expect(bad.calls).toBe(2);
  });

  it("1711-S2 an account Ride is fetched once and a miss is not kept", async () => {
    const found = { kind: "found", analysis: { id: "r" }, hasPower: true };
    const ok = await run(answers.accountRideLoader, "r", 200, {
      analysis: { id: "r" },
      hasPower: true,
    });
    expect(ok.out).toEqual([found, found]);
    expect(ok.calls).toBe(1);
    const bad = await run(answers.accountRideLoader, "r", 404, {});
    expect(bad.out).toEqual([{ kind: "missing" }, { kind: "missing" }]);
    expect(bad.calls).toBe(2);
  });

  it("1711-S3 the Calendar and Fitness screens use the cache loaders", () => {
    const read = (f: string) =>
      readFileSync(new URL(f, import.meta.url), "utf8");
    const cal = read("./AccountCalendar.tsx");
    const fit = read("./AccountFitness.tsx");
    for (const src of [cal, fit]) {
      expect(src).not.toContain("fetchStoredRide(");
      expect(src).not.toContain("fetchAccountRide(");
    }
    expect(cal).toContain("storedRideLoader(");
    expect(cal).toContain("accountRideLoader(");
    expect(fit).toContain("accountRideLoader(");
  });
});

describe("2200-S4 a stored Ride read again and the map code kept out of the shell", () => {
  it("2200-S4 the query refreshes lines held before the route, the worker skips map code, What's new names the map", async () => {
    expect(typeof answers.storedRideQuery).toBe("function");
    const urls: string[] = [];
    const fetcher: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ lines: ["a", "b", "c"] }), {
        status: 200,
      });
    };
    const client = createAnswerClient(async () => "t", fetcher);
    client.setQueryData(["storedRide", "s"], ["a", "b"]);
    const got = await client.fetchQuery(
      answers.storedRideQuery(async () => "t", "s", fetcher),
    );
    expect(got).toEqual(["a", "b", "c"]);
    expect(urls).toEqual(["/api/records-rides?stored=s"]);
    expect(
      await answers.storedRideLoader(client, async () => "t", fetcher)("s"),
    ).toEqual(["a", "b", "c"]);
    expect(urls).toHaveLength(1);
    const script = buildServiceWorker([
      "index.html",
      "assets/index-abc.js",
      "assets/index-abc.css",
      "assets/routeMap-def.js",
      "assets/routeMap-def.css",
      "assets/maplibre-gl-ghi.js",
      "assets/maplibre-gl-ghi.css",
      "assets/maplibre-gl-worker-jkl.mjs",
    ]);
    expect(script).toContain("assets/index-abc.js");
    expect(script).toContain("assets/index-abc.css");
    for (const f of [
      "routeMap-def.js",
      "routeMap-def.css",
      "maplibre-gl-ghi.js",
      "maplibre-gl-ghi.css",
      "maplibre-gl-worker-jkl.mjs",
    ])
      expect(script).not.toContain(f);
    const item = WHATS_NEW.find((i) => i.id === "ride-route-map");
    expect(item?.kind).toBe("feature");
    expect(item?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(item?.text).toBe(
      "An outdoor Ride with a route now shows a street map at the top of its page, coloured by the zones you rode in.",
    );
  });
});
