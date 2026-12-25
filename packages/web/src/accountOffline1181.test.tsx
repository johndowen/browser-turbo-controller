import "fake-indexeddb/auto";
import { QueryClient } from "@tanstack/react-query";
import { persistQueryClientSubscribe } from "@tanstack/react-query-persist-client";
import { Library, memoryLibraryStore } from "@turbo/core";
import { expect, it, vi } from "vitest";
import {
  ANSWER_MAX_AGE,
  answerPersister,
  followingAnswerPersister,
  forgetAccountSettings,
  openAnswerDb,
  persistedAnswers,
  restoreAnswers,
  switchAnswerDb,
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

it("1181-S3 signing out removes the kept account copy and the device's FTP is not used", async () => {
  const name = db();
  const client = new QueryClient();
  client.setQueryData(["settings"], { ftp: 300 });
  await answerPersister(name).persistClient(persistedAnswers(client));
  await forgetAccountSettings(client, name);
  const fresh = new QueryClient();
  await restoreAnswers(fresh, name);
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(250);
  const account = fresh.getQueryData(["settings"]) ?? {};
  expect(
    settings.rideSettings(settings.libraryWithAccount(lib, account), account)
      .ftp,
  ).toBeNull();
  expect(await settings.cachedSettings(name)).toEqual({});
});

it("1981-S4 opening the answer database already in use keeps its saved settings", async () => {
  const name = db();
  const saved = new QueryClient();
  saved.setQueryData(["settings"], { ftp: 276 });
  await answerPersister(name).persistClient(persistedAnswers(saved));
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  const client = new QueryClient();
  client.setQueryData(["calendar"], { days: [] });
  switchAnswerDb(name);
  const stop = persistQueryClientSubscribe({
    queryClient: client,
    persister: followingAnswerPersister(),
    buster: "",
  });
  await openAnswerDb(client, name);
  stop();
  vi.unstubAllGlobals();
  expect(client.getQueryData(["settings"])).toEqual({ ftp: 276 });
  expect(await settings.cachedSettings(name)).toEqual({ ftp: 276 });
  expect(fetchSpy).not.toHaveBeenCalled();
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
