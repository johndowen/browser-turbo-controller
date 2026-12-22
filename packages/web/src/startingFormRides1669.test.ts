import type { RideSummary } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { createAnswerClient } from "./accountAnswers.js";
import * as fitness from "./accountFitness.js";
import { saveSettingOptions } from "./accountSettings.js";

const now = () => new Date(2026, 11, 22, 12).getTime();
const summary = (id: string, day: string): RideSummary => ({
  id,
  name: id,
  startedAt: new Date(`${day}T12:00:00`).getTime(),
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  loadSource: "power",
  outdoor: false,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

describe("1669 starting Fitness change", () => {
  it("1669-S1 changing the starting Fitness asks the Fitness days again but keeps the Rides list", async () => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async (u) => {
      urls.push(String(u));
      return new Response(JSON.stringify({ rides: [] }));
    };
    const client = createAnswerClient(async () => "tok", fetcher);
    client.setQueryData(
      ["fitnessRides"],
      [summary("A", "2026-12-10"), summary("B", "2026-12-20")],
    );
    await saveSettingOptions(client, fetcher, "tok").onSuccess(undefined, {
      key: "startingForm",
      value: { fitness: 60, fatigue: 50, asOf: "2026-12-01" },
    });
    urls.length = 0;
    await fitness.fitnessQuery(client, async () => "tok", fetcher).queryFn();
    expect(urls).toEqual(["/api/fitness"]);
    urls.length = 0;
    await fitness
      .fitnessRidesQuery(client, async () => "tok", fetcher, now)
      .queryFn();
    expect(urls).toHaveLength(1);
    expect(
      urls[0]?.startsWith("/api/calendar?from=2016-12-24&to=2026-12-22&tz="),
    ).toBe(true);
  });
});
