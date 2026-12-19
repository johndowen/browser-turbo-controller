import { readFileSync } from "node:fs";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type StoredWorkout,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readAccountData, restoreAccountPlans } from "./accountBackup.js";
import { PLANS_KEY } from "./accountPlans.js";
import { mergeWorkouts, WORKOUTS_KEY } from "./accountWorkouts.js";
import { SettingsScreen } from "./SettingsScreen.js";

it("1369-S3 the delete control says it deletes this device's data, not all data", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = renderToStaticMarkup(
    <SettingsScreen
      library={library}
      rideFiles={null}
      onChange={() => undefined}
      onBack={() => undefined}
      onRunSetup={() => undefined}
      onDataChanged={() => undefined}
    />,
  );
  expect(html).toContain("Delete this device&#x27;s data");
  expect(html).not.toContain("Delete all data");
});

const workout = (id: string): StoredWorkout => ({
  id,
  name: id,
  text: "-30m 60%",
});
const plan = (date: string, load: number | null) => ({
  date,
  name: `plan ${date}`,
  text: "-30m 60%",
  load,
});
const json = (body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

describe("1369-S1 the backup holds what the signed-in Rider sees", () => {
  const accountFetch: typeof fetch = async (url) =>
    String(url).includes("plans")
      ? json({ plans: [plan("2026-12-20", 60), plan("2026-12-22", null)] })
      : json({
          workouts: [workout("a"), workout("b")],
        });

  it("1369-S1 online reads the account's Workouts and Planned Workouts", async () => {
    onlineManager.setOnline(true);
    const data = await readAccountData(
      new QueryClient(),
      accountFetch,
      "token",
    );
    expect(data?.workouts.map((w) => w.id)).toEqual(["a", "b"]);
    expect(data?.plans.map((p) => p.date)).toEqual([
      "2026-12-20",
      "2026-12-22",
    ]);
    expect(data?.plans[1]?.load).toBeNull();
  });

  it("1369-S1 offline falls back to the cache, and gives nothing when never loaded", async () => {
    onlineManager.setOnline(false);
    const client = new QueryClient();
    expect(await readAccountData(client, accountFetch, "token")).toBeNull();
    client.setQueryData(WORKOUTS_KEY, [workout("a")]);
    client.setQueryData(PLANS_KEY, [plan("2026-12-20", 60)]);
    const data = await readAccountData(client, accountFetch, "token");
    expect(data?.workouts.map((w) => w.id)).toEqual(["a"]);
    expect(data?.plans).toHaveLength(1);
    onlineManager.setOnline(true);
  });

  it("1369-S1 the device copy wins for a shared id", () => {
    const device = { ...workout("a"), name: "device" };
    const merged = mergeWorkouts([device], [workout("a"), workout("b")]);
    expect(merged.map((w) => w.id)).toEqual(["a", "b"]);
    expect(merged[0]?.name).toBe("device");
  });
});

describe("1369-S2 Restore adds the backup's Planned Workouts to the account", () => {
  it("1369-S2 saves each plan and sends no delete request", async () => {
    onlineManager.setOnline(true);
    const calls: { method: string; body: string }[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      calls.push({
        method: init?.method ?? "GET",
        body: String(init?.body ?? ""),
      });
      return new Response("{}", { status: 200 });
    };
    const ok = await restoreAccountPlans(new QueryClient(), fetcher, "t", [
      plan("2026-12-21", 55),
      { date: "2026-12-23", name: "W", text: "-30m 60%" },
    ]);
    expect(ok).toBe(true);
    expect(calls.map((c) => c.method)).toEqual(["PUT", "PUT"]);
    expect(JSON.parse(calls[0]?.body ?? "{}")).toMatchObject({
      date: "2026-12-21",
      load: 55,
    });
    expect(JSON.parse(calls[1]?.body ?? "{}")).toMatchObject({
      date: "2026-12-23",
      load: null,
    });
  });

  it("1369-S2 a failed save is reported", async () => {
    onlineManager.setOnline(true);
    const fetcher: typeof fetch = async () =>
      new Response("{}", { status: 500 });
    const ok = await restoreAccountPlans(new QueryClient(), fetcher, "t", [
      plan("2026-12-21", 55),
    ]);
    expect(ok).toBe(false);
  });
});

describe("1480 backup Rides come from the account only", () => {
  it("1480-S1 takes the account's Rides and names what it could not read", async () => {
    const { accountBackupRides } = await import(
      "./accountBackupRides.js"
    ).catch(() => ({ accountBackupRides: undefined }));
    expect(accountBackupRides).toBeTypeOf("function");
    const got = await accountBackupRides?.({
      index: {
        ids: ["u", "o"],
        missing: [
          { id: "m", name: "Morning ride" },
          { id: "p", name: "Hill ride", preparing: true },
        ],
      },
      read: async (id: string) => (id === "u" ? ["account-u"] : null),
    });
    expect(got?.rideIds).toEqual(["u"]);
    expect(await got?.readRide("u")).toEqual(["account-u"]);
    expect(got?.unnamed).toEqual(["Morning ride", "o"]);
    expect(got?.preparing).toEqual(["Hill ride"]);
  });

  it("1480-S2 backUp reads no device Ride File", () => {
    const src = readFileSync(
      new URL("./SettingsScreen.tsx", import.meta.url),
      "utf8",
    );
    const cut = src.slice(
      src.indexOf("const backUp = async"),
      src.indexOf("const restore = async"),
    );
    expect(cut).toContain("accountBackupRides(");
    expect(cut).not.toContain("rideFiles");
  });

  it("1480-S3 Back up is disabled with no signed-in Rider", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "id");
    const html = renderToStaticMarkup(
      <SettingsScreen
        library={library}
        rideFiles={memoryRideFileStore()}
        onChange={() => undefined}
        onBack={() => undefined}
        onRunSetup={() => undefined}
        onDataChanged={() => undefined}
      />,
    );
    const button = html.match(/<button[^>]*>\s*Back up\s*<\/button>/)?.[0];
    expect(button).toContain('disabled=""');
  });
});
