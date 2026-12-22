import { readFileSync } from "node:fs";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { readAccountData } from "./accountBackup.js";
import { PLANS_KEY } from "./accountPlans.js";
import { WORKOUTS_KEY } from "./accountWorkouts.js";

const answers = await import("./accountAnswers.js");
const { storedIndexLoader = () => async () => undefined } = answers;
const asFetch = (
  f: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): typeof fetch => f;
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status });

afterEach(() => onlineManager.setOnline(true));

describe("1732-S1 readAccountData goes through the cache", () => {
  it("1732-S1 gives the account's data and keeps it in the cache", async () => {
    onlineManager.setOnline(true);
    const client = new QueryClient();
    const fetcher = asFetch(async (url) =>
      String(url).includes("workouts")
        ? json({
            workouts: [
              { id: "a", name: "a", text: "-30m 60%" },
              { id: "b", name: "b", text: "-30m 60%" },
            ],
          })
        : json({
            plans: [
              { date: "2026-12-20", name: "p", text: "-30m 60%", load: 60 },
            ],
          }),
    );
    const data = await readAccountData(client, fetcher, "token");
    expect(data?.workouts.map((w) => w.id)).toEqual(["a", "b"]);
    expect(data?.plans.map((p) => p.date)).toEqual(["2026-12-20"]);
    expect(
      client.getQueryData<{ id: string }[]>(WORKOUTS_KEY)?.map((w) => w.id),
    ).toEqual(["a", "b"]);
    expect(
      client.getQueryData<{ date: string }[]>(PLANS_KEY)?.map((p) => p.date),
    ).toEqual(["2026-12-20"]);
  });
});

describe("1732-S2 loaders", () => {
  it("1732-S2 the index loader reads once and keeps the answer", async () => {
    const client = new QueryClient();
    const calls: { url: string; auth: string | null }[] = [];
    const fetcher = asFetch(async (url, init) => {
      calls.push({
        url: String(url),
        auth: new Headers(init?.headers).get("Authorization"),
      });
      return json({ ids: ["u"], missing: [] });
    });
    const got = await storedIndexLoader(client, async () => "t", fetcher)();
    expect(got).toEqual({ ids: ["u"], missing: [] });
    expect(calls).toEqual([
      { url: "/api/records-rides?stored=", auth: "Bearer t" },
    ]);
    expect(client.getQueryData(["storedIndex"])).toEqual({
      ids: ["u"],
      missing: [],
    });
    const bad = asFetch(async () => json({}, 500));
    expect(
      await storedIndexLoader(new QueryClient(), async () => "t", bad)(),
    ).toBeNull();
  });

  it("1732-S2 a Ride read only for a backup is not kept", async () => {
    const fetcher = asFetch(async () => json({ lines: ["x"] }));
    const client = new QueryClient();
    expect(
      await answers.storedRideLoader(
        client,
        async () => "t",
        fetcher,
        false,
      )("r1"),
    ).toEqual(["x"]);
    expect(client.getQueryData(["storedRide", "r1"])).toBeUndefined();
    const kept = new QueryClient();
    expect(
      await answers.storedRideLoader(kept, async () => "t", fetcher)("r1"),
    ).toEqual(["x"]);
    expect(kept.getQueryData(["storedRide", "r1"])).toEqual(["x"]);
  });
});

describe("1732-S3 Settings reads through the cache", () => {
  it("1732-S3 backUp uses the loaders and no direct fetch remains", () => {
    const src = readFileSync(
      new URL("./SettingsScreen.tsx", import.meta.url),
      "utf8",
    );
    expect(src).not.toContain("fetchStoredIndex(");
    expect(src).not.toContain("fetchStoredRide(");
    const part = src.slice(
      src.indexOf("const backUp = async"),
      src.indexOf("const restore = async"),
    );
    expect(part).toContain("storedIndexLoader(");
    expect(part).toContain("storedRideLoader(");
  });
});
