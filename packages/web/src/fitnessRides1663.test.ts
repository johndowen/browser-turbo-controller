import type { RideSummary } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { createAnswerClient, refreshAnswers } from "./accountAnswers.js";
import * as fitness from "./accountFitness.js";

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
  it("1663-S2 asks from the newest held Ride's day", async () => {
    const r = await run(true, () => {}, [
      ride("B", "2026-12-20"),
      ride("C", "2026-12-21"),
    ]);
    expect(r.urls).toHaveLength(1);
    expect(
      r.urls[0]?.startsWith("/api/calendar?from=2026-12-20&to=2026-12-22&tz="),
    ).toBe(true);
    expect(r.ids).toEqual(["A", "B", "C"]);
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
  it("1663-S4 asks from the refreshed day", async () => {
    const r = await run(true, (c) => refreshAnswers(c, "2026-12-05"), [
      ride("B", "2026-12-20"),
    ]);
    expect(r.urls).toHaveLength(1);
    expect(
      r.urls[0]?.startsWith("/api/calendar?from=2026-12-05&to=2026-12-22&tz="),
    ).toBe(true);
    expect(r.ids).toEqual(["B"]);
  });
});

describe("1693 Ride bests are one cached answer", async () => {
  const { persistedAnswers } = await import("./accountCache.js");
  const { hydrate } = await import("@tanstack/react-query");
  const accountAnswers = await import("./accountAnswers.js");
  const loaderOf = accountAnswers.rideBestsLoader as
    | ((
        c: unknown,
        t: () => Promise<string | null>,
        f: typeof fetch,
      ) => () => Promise<unknown>)
    | undefined;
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
  const call = async (
    l: typeof loaderOf,
    ...a: [unknown, typeof token, typeof fetch]
  ) => (l ? l(...a)() : "missing");

  it("1693-S1 three loader calls fetch once", async () => {
    const { state, fetcher, client } = setup();
    const out = [];
    for (let i = 0; i < 3; i++)
      out.push(await call(loaderOf, client, token, fetcher));
    expect(out).toEqual([[R1], [R1], [R1]]);
    expect(state.calls).toBe(1);
  });

  it("1693-S2 refreshing asks again, a quiet first sync does not", async () => {
    const a = setup();
    await call(loaderOf, a.client, token, a.fetcher);
    refreshAnswers(a.client, "2026-12-20");
    a.state.rides = [R2];
    expect(await call(loaderOf, a.client, token, a.fetcher)).toEqual([R2]);
    expect(a.state.calls).toBe(2);
    const b = setup();
    await call(loaderOf, b.client, token, b.fetcher);
    refreshAnswers(b.client, null);
    expect(await call(loaderOf, b.client, token, b.fetcher)).toEqual([R1]);
    expect(b.state.calls).toBe(1);
  });

  it("1693-S3 a hydrated client does not ask again", async () => {
    const a = setup();
    await call(loaderOf, a.client, token, a.fetcher);
    const second = createAnswerClient(token, a.fetcher);
    hydrate(second, persistedAnswers(a.client).clientState);
    expect(await call(loaderOf, second, token, a.fetcher)).toEqual([R1]);
    expect(a.state.calls).toBe(1);
  });

  it("1693-S4 a failed answer is never kept", async () => {
    const a = setup(500);
    const first = await call(loaderOf, a.client, token, a.fetcher);
    const second = await call(loaderOf, a.client, token, a.fetcher);
    expect([first, second]).toEqual([null, null]);
    expect(a.state.calls).toBe(2);
  });
});
