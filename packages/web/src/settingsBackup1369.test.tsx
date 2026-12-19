import { onlineManager, QueryClient } from "@tanstack/react-query";
import { Library, memoryLibraryStore, type StoredWorkout } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readAccountData, restoreAccountPlans } from "./accountBackup.js";
import { PLANS_KEY } from "./accountPlans.js";
import { mergeWorkouts, WORKOUTS_KEY } from "./accountWorkouts.js";
import { SettingsScreen } from "./SettingsScreen.js";

it("1482-S1 Settings has no Delete this device and the summary reads Backup and restore", async () => {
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
  expect(html).not.toContain("Delete this device");
  expect(html).toContain("<summary>Backup and restore</summary>");
});

it("1482-S3 SettingsScreen and App carry no deviceSearch or onForgetRemote", async () => {
  const { readFileSync } = await import("node:fs");
  const dir = new URL(".", import.meta.url);
  const screen = readFileSync(new URL("SettingsScreen.tsx", dir), "utf8");
  const app = readFileSync(new URL("App.tsx", dir), "utf8");
  expect(screen).not.toContain("deviceSearch");
  expect(screen).not.toContain("onForgetRemote");
  const el = app.slice(app.indexOf("<AccountSettings"));
  const tag = el.slice(0, el.indexOf("/>"));
  expect(tag).not.toContain("deviceSearch=");
  expect(tag).not.toContain("onForgetRemote=");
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
