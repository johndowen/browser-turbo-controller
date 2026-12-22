import type { RideSummary } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { createAnswerClient, refreshAnswers } from "./accountAnswers.js";
import * as fitness from "./accountFitness.js";
import { saveSettingOptions } from "./accountSettings.js";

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
  it("1669-S1 changing the starting Fitness asks the Fitness days again but keeps the Rides list", async () => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async (u) => {
      urls.push(String(u));
      return new Response(JSON.stringify({ rides: [] }));
    };
    const client = createAnswerClient(async () => "tok", fetcher);
    client.setQueryData(["fitnessRides"], summaries());
    await saveSettingOptions(client, fetcher, "tok").onSuccess(undefined, {
      key: "startingForm",
      value: { fitness: 60, fatigue: 50, asOf: "2026-12-01" },
    });
    expect(fitness.fullNext.has(client)).toBe(true);
    urls.length = 0;
    await fitness
      .fitnessRidesQuery(client, async () => "tok", fetcher, now)
      .queryFn();
    expect(urls).toHaveLength(1);
    expect(
      urls[0]?.startsWith("/api/calendar?from=2026-12-20&to=2026-12-22&tz="),
    ).toBe(true);
  });
});
