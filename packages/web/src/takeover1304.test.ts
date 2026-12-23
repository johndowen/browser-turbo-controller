import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { importedServerId } from "@turbo/core";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";

let indexedDbDeviceStore: typeof import("./deviceStore").indexedDbDeviceStore;
let indexedDbLibraryStore: typeof import("./storage").indexedDbLibraryStore;
let indexedDbRideFileStore: typeof import("./storage").indexedDbRideFileStore;
let takeOver: ((account: string) => Promise<void>) | undefined;
let TAKEOVER_KEY: string | undefined;

const load = async () => {
  vi.resetModules();
  vi.stubGlobal("indexedDB", new IDBFactory());
  ({ indexedDbDeviceStore } = await import("./deviceStore"));
  ({ indexedDbLibraryStore, indexedDbRideFileStore } = await import(
    "./storage"
  ));
  const t = await import("./takeover").catch(() => undefined);
  takeOver = t?.takeOver;
  TAKEOVER_KEY = t?.TAKEOVER_KEY;
};

const w1 = { id: "w1", name: "A", text: "t" };
const w2 = { id: "w2", name: "B", text: "u" };
const plan = { date: "2026-12-14", name: "W", text: "t", load: null };
const profile = { ftp: 200, intervalsId: "i123" };
const r1 = ["a1", "a2", "a3"];
const r2 = ["b1", "b2", "b3", "b4", "b5"];
let n = 0;
let acc = "";

const seed = async (empty = false) => {
  if (empty) return;
  const lib = await indexedDbLibraryStore();
  await lib.putWorkout(w1);
  await lib.putWorkout(w2);
  await lib.putPlan(plan);
  await lib.putProfile(profile);
  const files = await indexedDbRideFileStore(() => undefined);
  const f1 = files.file("r1");
  for (const l of r1) f1.append(l);
  const f2 = files.file("r2");
  for (const l of r2) f2.append(l);
  const dev = await indexedDbDeviceStore<{ id: string }>();
  await dev.save("rides", [{ id: "r1" }, { id: "r2" }]);
  await dev.outbox.save("rides.position", [
    { id: "p", failures: 0, lastTriedAt: 1 },
  ]);
  await dev.outbox.save("rides.uploaded", [
    { id: "r1", failures: 0, lastTriedAt: 1 },
  ]);
  await dev.confirmed?.save("rides", { r1: "x" });
  await files.read("r2");
};

const run = async (account: string) => {
  if (!takeOver) throw new Error("takeover missing");
  await takeOver(account);
};

const areaOf = async (account?: string) => {
  const lib = await indexedDbLibraryStore(account);
  const files = await indexedDbRideFileStore(() => undefined, account);
  const dev = await indexedDbDeviceStore<{ id: string }>(undefined, account);
  const ids = await files.ids();
  const rides: Record<string, string[]> = {};
  for (const id of ids) rides[id] = await files.read(id);
  return {
    workouts: await lib.listWorkouts(),
    plans: await lib.listPlans(),
    profile: await lib.getProfile(),
    rides,
    records: await dev.load("rides"),
    uploads: await dev.outbox.load("rides.sendQueue"),
    position: await dev.outbox.load("rides.position"),
    uploaded: await dev.outbox.load("rides.uploaded"),
    uploadedAt: await dev.outbox.load("rides.uploadedAt"),
    confirmed: await dev.confirmed?.load("rides"),
  };
};

beforeEach(async () => {
  await load();
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  });
  acc = `acc${n++}`;
});

describe("1304 takeover", () => {
  it("1304-S1 the first account takes over the no-account area", async () => {
    await seed();
    const before = await areaOf();
    await run(acc);
    const a = await areaOf(acc);
    expect(a.workouts.map((w) => w.id).sort()).toEqual(["w1", "w2"]);
    expect(a.plans).toEqual([plan]);
    expect(a.profile).toEqual(profile);
    expect(a.rides).toEqual({ r1, r2 });
    expect(a.records).toEqual([]);
    expect(a.uploads.map((u) => u.id).sort()).toEqual(["r1", "r2"]);
    expect(a.uploads.every((u) => u.failures === 0)).toBe(true);
    expect([a.position, a.uploaded, a.uploadedAt]).toEqual([[], [], []]);
    expect(a.confirmed).toEqual({});
    expect(await areaOf()).toEqual(before);
    expect(
      JSON.parse(localStorage.getItem(TAKEOVER_KEY ?? "x") ?? "null"),
    ).toMatchObject({
      account: acc,
    });
    expect(
      readFileSync(
        new URL("../../../docs/storage.md", import.meta.url),
        "utf8",
      ),
    ).toContain(`\`${TAKEOVER_KEY}\``);
  });

  it("1304-S1 an empty no-account area takes over without error", async () => {
    await seed(true);
    await run(acc);
    const a = await areaOf(acc);
    expect(a.workouts).toEqual([]);
    expect(a.rides).toEqual({});
    expect(a.uploads).toEqual([]);
    expect(
      JSON.parse(localStorage.getItem(TAKEOVER_KEY ?? "x") ?? "null"),
    ).toMatchObject({
      account: acc,
    });
  });

  it("1304-S2 a second account gets nothing, and a finished takeover is not repeated", async () => {
    await seed();
    await run(acc);
    const first = await areaOf(acc);
    const before = await areaOf();
    await run("other1");
    const b = await areaOf("other1");
    expect(b.workouts).toEqual([]);
    expect(b.rides).toEqual({});
    expect(b.uploads).toEqual([]);
    expect(b.profile).toBeNull();
    await run(acc);
    expect(await areaOf(acc)).toEqual(first);
    expect(await areaOf()).toEqual(before);
  });

  it("1304-S2 a second account gets nothing while the first is unfinished", async () => {
    await seed();
    if (!TAKEOVER_KEY) throw new Error("takeover missing");
    localStorage.setItem(
      TAKEOVER_KEY,
      JSON.stringify({ account: acc, done: false }),
    );
    const before = await areaOf();
    await run("other2");
    const b = await areaOf("other2");
    expect(b.workouts).toEqual([]);
    expect(b.rides).toEqual({});
    expect(b.uploads).toEqual([]);
    expect(await areaOf()).toEqual(before);
    await run(acc);
    expect((await areaOf(acc)).rides).toEqual({ r1, r2 });
  });

  it("1304-S3 a takeover stopped part-way finishes without copying twice", async () => {
    await seed();
    if (!TAKEOVER_KEY) throw new Error("takeover missing");
    localStorage.setItem(
      TAKEOVER_KEY,
      JSON.stringify({ account: acc, done: false }),
    );
    const lib = await indexedDbLibraryStore(acc);
    await lib.putWorkout(w1);
    const own = { ...plan, name: "Mine" };
    await lib.putPlan(own);
    const files = await indexedDbRideFileStore(() => undefined, acc);
    const part = files.file("r2");
    part.append("b1");
    part.append("b2");
    await files.read("r2");
    await run(acc);
    const a = await areaOf(acc);
    expect(a.rides).toEqual({ r1, r2 });
    expect(a.workouts.map((w) => w.id).sort()).toEqual(["w1", "w2"]);
    expect(a.plans).toEqual([own]);
    expect(a.uploads.map((u) => u.id).sort()).toEqual(["r1", "r2"]);
    expect(JSON.parse(localStorage.getItem(TAKEOVER_KEY) ?? "null")).toEqual({
      account: acc,
      done: true,
    });
    await run(acc);
    expect(await areaOf(acc)).toEqual(a);
  });
});

it("1787-S7 a takeover queues every copied Ride File under its account id and copies no records", async () => {
  await seed();
  const files = await indexedDbRideFileStore(() => undefined);
  files.file("outdoor:x").append("l1");
  await files.read("outdoor:x");
  await run(acc);
  const a = await areaOf(acc);
  expect(a.uploads.map((u) => u.id).sort()).toEqual(
    ["r1", "r2", importedServerId("outdoor:x")].sort(),
  );
  expect(a.uploads.every((u) => u.failures === 0)).toBe(true);
  expect(a.records).toEqual([]);
});
