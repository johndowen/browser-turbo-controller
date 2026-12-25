import "fake-indexeddb/auto";
import {
  MutationObserver,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import {
  handleSettingRecords,
  type SettingRecordRow,
} from "server/api/_lib/settingRecords.js";
import { afterEach, expect, it } from "vitest";
import * as cache from "./accountCache.js";

const mod = await import("./accountSettings.js").catch(() => undefined);
const wrapper = await import("./AccountSettings.js").catch(() => undefined);

afterEach(() => onlineManager.setOnline(true));

const NOW = 1_800_000_000_000;

const account = (initial: SettingRecordRow[] = []) => {
  const rows = new Map(initial.map((r) => [r.key, r]));
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${String(url)}`);
    const reply = await handleSettingRecords(
      {
        method,
        authorization: new Headers(init?.headers).get("Authorization") ?? "",
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        now: NOW,
      },
      {
        auth: { verify: async (t) => (t === "tok" ? { userId: "u1" } : null) },
        db: {
          list: async () => [...rows.values()],
          put: async (_u, r) => void rows.set(r.key, r),
          putAll: async (_u, api) => void api.map((r) => rows.set(r.key, r)),
        },
      },
    );
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  return { fetcher, rows, calls };
};

const held = (key: string, value: unknown): SettingRecordRow => ({
  key,
  value: JSON.stringify(value),
  at: NOW - 1000,
});

const noop = () => undefined;

const screen = async (client: QueryClient) => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  return wrapper?.AccountSettings
    ? renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <wrapper.AccountSettings
            library={library}
            commands={null}
            onChange={noop}
            onBack={noop}
            onRunSetup={noop}
            onDataChanged={noop}
          />
        </QueryClientProvider>,
      )
    : "";
};

it("1097-S1 the Settings screen opens online and shows the account's settings from its answer", async () => {
  const api = account([held("ftp", 287), held("riderWeight", 71)]);
  const client = new QueryClient();
  const fetched = await mod?.fetchAccountSettings(api.fetcher, "tok");
  expect(fetched?.ftp).toBe(287);
  client.setQueryData(["settings"], fetched);
  const html = await screen(client);
  expect(html).toContain('value="287"');
  expect(html).toContain('value="71"');
});

it("1097-S2 a save goes straight to the account and another device sees it at its next open", async () => {
  const api = account([held("ftp", 200)]);
  const client = new QueryClient();
  client.setQueryData(["settings"], { ftp: 200 });
  const options = mod?.saveSettingOptions(
    client,
    api.fetcher,
    "tok",
    () => NOW,
  );
  if (options)
    await new MutationObserver(client, options).mutate({
      key: "ftp",
      value: 310,
    });
  expect(client.getQueryState(["settings"])?.isInvalidated).toBe(true);
  const other = await mod?.fetchAccountSettings(api.fetcher, "tok");
  expect(other?.ftp).toBe(310);
});

it("1097-S3 offline a save says it needs a connection, queues nothing, and cached settings still show", async () => {
  const api = account();
  const client = new QueryClient();
  client.setQueryData(["settings"], { ftp: 244 });
  onlineManager.setOnline(false);
  const options = mod?.saveSettingOptions(
    client,
    api.fetcher,
    "tok",
    () => NOW,
  );
  const failure = options
    ? await new MutationObserver(client, options)
        .mutate({ key: "ftp", value: 300 })
        .then(
          () => "saved",
          (e: unknown) => (e instanceof Error ? e.message : String(e)),
        )
    : "";
  expect(failure).toBe("Needs a connection to save");
  expect(api.calls).toEqual([]);
  expect(
    client
      .getMutationCache()
      .getAll()
      .filter((m) => m.state.isPaused),
  ).toEqual([]);
  const html = await screen(client);
  expect(html).toContain("Needs a connection to save");
  expect(html).toContain('value="244"');
});

it("1097-S4 offline with cached settings a Ride starts with the cached threshold, weight and zones", async () => {
  const first = new QueryClient();
  first.setQueryData(["settings"], {
    ftp: 260,
    riderWeight: 64,
    thresholdHeartRate: 171,
  });
  await cache
    .answerPersister("s4-1097")
    .persistClient(cache.persistedAnswers(first));
  onlineManager.setOnline(false);
  const cached = await mod?.cachedSettings("s4-1097");
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const ride = mod?.rideSettings(library, cached ?? {});
  expect(ride?.ftp).toBe(260);
  expect(ride?.riderWeight).toBe(64);
  expect(ride?.thresholdHeartRate).toBe(171);
});
