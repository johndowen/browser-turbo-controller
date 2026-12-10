import "fake-indexeddb/auto";
import { QueryClient } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { expect, it, vi } from "vitest";
import {
  ANSWER_MAX_AGE,
  answerPersister,
  forgetAccountSettings,
  persistedAnswers,
  restoreAnswers,
} from "./accountCache.js";
import * as settings from "./accountSettings.js";

const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;
let n = 0;
const db = () => `db-1181-${n++}`;

const saveAt = async (
  name: string,
  ageDays: number,
  data: Record<string, unknown>,
) => {
  vi.setSystemTime(NOW - ageDays * DAY);
  const c = new QueryClient();
  for (const [k, v] of Object.entries(data)) c.setQueryData([k], v);
  await answerPersister(name).persistClient(persistedAnswers(c));
  vi.setSystemTime(NOW);
};

const library = () => Library.open(memoryLibraryStore(), () => "id");

it("1181-S1 settings fetched 10 days ago still start a Ride at 276 W offline", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const name = db();
  await saveAt(name, 10, { settings: { ftp: 276 } });
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  const client = new QueryClient();
  await restoreAnswers(client, name);
  const lib = await library();
  const ride = settings.rideSettings(
    lib,
    client.getQueryData(["settings"]) ?? {},
  );
  expect(ride.ftp).toBe(276);
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("1181-S2 a cached Calendar answer persisted 8 days ago is dropped", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const name = db();
  await saveAt(name, 8, { calendar: [1], settings: { ftp: 276 } });
  const client = new QueryClient();
  await restoreAnswers(client, name);
  expect(ANSWER_MAX_AGE).toBe(7 * DAY);
  expect(client.getQueryData(["calendar"])).toBeUndefined();
  vi.useRealTimers();
});

it("1181-S3 signing out removes the kept account copy so the device profile ftp is used", async () => {
  const name = db();
  const client = new QueryClient();
  client.setQueryData(["settings"], { ftp: 300 });
  await answerPersister(name).persistClient(persistedAnswers(client));
  await forgetAccountSettings(client, name);
  const fresh = new QueryClient();
  await restoreAnswers(fresh, name);
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(250);
  expect(
    settings.rideSettings(lib, fresh.getQueryData(["settings"]) ?? {}).ftp,
  ).toBe(250);
  expect(await settings.cachedSettings(name)).toEqual({});
});

it("1181-S4 after A signs out, B's sign-in never shows A's 300", async () => {
  const name = db();
  const client = new QueryClient();
  client.setQueryData(["settings"], { ftp: 300 });
  await answerPersister(name).persistClient(persistedAnswers(client));
  await forgetAccountSettings(client, name);
  expect(client.getQueryData(["settings"])).toBeUndefined();
  const next = new QueryClient();
  await restoreAnswers(next, name);
  expect(next.getQueryData(["settings"])).toBeUndefined();
  next.setQueryData(["settings"], { ftp: 220 });
  expect(next.getQueryData(["settings"])).toEqual({ ftp: 220 });
});
