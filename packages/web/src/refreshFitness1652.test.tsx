import "fake-indexeddb/auto";
import { QueryObserver } from "@tanstack/react-query";
import type { FitnessDay } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { createAnswerClient, refreshAnswers } from "./accountAnswers.js";
import * as fitnessModule from "./accountFitness.js";

const day = (date: string): FitnessDay => ({
  date,
  load: 0,
  fitness: 40,
  fatigue: 30,
  form: 10,
});
const held20 = () =>
  Array.from({ length: 20 }, (_, i) =>
    day(`2026-12-${String(i + 1).padStart(2, "0")}`),
  );
const newDay = {
  date: "2026-12-21",
  load: 50,
  fitness: 41,
  fatigue: 35,
  form: 6,
};

describe("1652 refreshing the Fitness chart", () => {
  it("1652-S1 a refresh while the account is being asked cancels that ask and asks for every day", async () => {
    let open: () => void = () => {};
    const gate = new Promise<void>((r) => {
      open = r;
    });
    const urls: string[] = [];
    const fetcher: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ days: [newDay] }));
    };
    const client = createAnswerClient(async () => {
      await gate;
      return "tok";
    }, fetcher);
    client.setQueryData(["fitness"], held20());
    const observer = new QueryObserver(client, { queryKey: ["fitness"] });
    const unsub = observer.subscribe(() => {});
    refreshAnswers(client);
    const again = fitnessModule.refreshFitness(client);
    open();
    await again;
    unsub();
    expect(urls).toEqual(["/api/fitness"]);
    expect(client.getQueryData(["fitness"])).toEqual([newDay]);
  });

  it("1652-S2 a refresh with nothing running asks only for days after the newest", async () => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ days: [newDay] }));
    };
    const client = createAnswerClient(async () => "tok", fetcher);
    client.setQueryData(["fitness"], held20());
    const observer = new QueryObserver(client, { queryKey: ["fitness"] });
    const unsub = observer.subscribe(() => {});
    await fitnessModule.refreshFitness(client);
    unsub();
    expect(urls).toEqual(["/api/fitness?since=2026-12-20"]);
    const data = client.getQueryData<FitnessDay[]>(["fitness"]);
    expect(data).toHaveLength(21);
    expect(data?.[20]?.date).toBe("2026-12-21");
  });
});

describe("1656 refreshing from a Ride's day", () => {
  const run = async (from: string | null) => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ days: [newDay] }));
    };
    const client = createAnswerClient(async () => "tok", fetcher);
    client.setQueryData(["fitness"], held20());
    refreshAnswers(client, from);
    await client.fetchQuery({ queryKey: ["fitness"] });
    return { urls, data: client.getQueryData<FitnessDay[]>(["fitness"]) };
  };

  it("1656-S1 a refresh from a day asks from the day before it and keeps the earlier days", async () => {
    const { urls, data } = await run("2026-12-10");
    expect(urls).toEqual(["/api/fitness?since=2026-12-09"]);
    expect(data).toEqual([...held20().slice(0, 9), newDay]);
  });

  it("1656-S2 a refresh from no day asks for the days after the newest", async () => {
    const { urls, data } = await run(null);
    expect(urls).toEqual(["/api/fitness?since=2026-12-20"]);
    expect(data).toHaveLength(21);
    expect(data?.[20]?.date).toBe("2026-12-21");
  });

  it("1656-S3 a refresh from a day after the newest asks after the newest", async () => {
    const { urls } = await run("2026-12-25");
    expect(urls).toEqual(["/api/fitness?since=2026-12-20"]);
  });
});
