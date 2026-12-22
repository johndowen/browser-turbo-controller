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
    expect(urls.every((u) => u === "/api/fitness")).toBe(true);
    expect(client.getQueryData(["fitness"])).toEqual([newDay]);
  });
});

describe("1718 the Fitness query asks for the whole series", () => {
  const setup = () => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ days: [newDay] }));
    };
    const client = createAnswerClient(async () => "tok", fetcher);
    client.setQueryData(["fitness"], held20());
    return { urls, fetcher, client };
  };

  it("1718-S1 the query asks for every day and keeps no held day", async () => {
    const { urls, fetcher, client } = setup();
    const got = await fitnessModule
      .fitnessQuery(client, async () => "tok", fetcher)
      .queryFn();
    expect(urls).toEqual(["/api/fitness"]);
    expect(got).toEqual([newDay]);
  });

  it("1718-S2 a refresh from a day still asks for every day", async () => {
    const { urls, fetcher, client } = setup();
    refreshAnswers(client, "2026-12-10");
    const got = await fitnessModule
      .fitnessQuery(client, async () => "tok", fetcher)
      .queryFn();
    expect(urls.every((u) => u === "/api/fitness")).toBe(true);
    expect(got).toEqual([newDay]);
  });

  it("1718-S3 the module has no delta flags and fetchAccountFitness takes two arguments", () => {
    expect("fullNext" in fitnessModule).toBe(false);
    expect("fromDayNext" in fitnessModule).toBe(false);
    expect(fitnessModule.fetchAccountFitness.length).toBe(2);
  });
});
