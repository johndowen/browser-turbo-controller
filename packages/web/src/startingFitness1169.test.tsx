import "fake-indexeddb/auto";
import { QueryClient } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import {
  handleSettingRecords,
  type SettingRecordRow,
} from "server/api/_lib/settingRecords.js";
import { expect, it } from "vitest";

const mod = await import("./accountSettings.js").catch(() => undefined);

const NOW = 1_800_000_000_000;
const account = () => {
  const rows = new Map<string, SettingRecordRow>();
  const fetcher: typeof fetch = async (_url, init) => {
    const reply = await handleSettingRecords(
      {
        method: init?.method ?? "GET",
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
  return fetcher;
};

it("1169-S1 starting Fitness and Fatigue saved to the account are read back by Settings", async () => {
  const fetcher = account();
  const client = new QueryClient();
  const form = { fitness: 60, fatigue: 50, asOf: "2026-09-01" };
  await mod
    ?.saveSettingOptions(client, fetcher, "tok", () => NOW - 1)
    .mutationFn({
      key: "startingForm",
      value: form,
    });
  const back = await mod?.fetchAccountSettings(fetcher, "tok");
  expect(back?.startingForm).toEqual(form);
});

it("1169-S7 the Calendar and Fitness read the account's starting form when the device has none", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const form = { fitness: 70, fatigue: 50, asOf: "2026-09-01" };
  const merged = mod?.libraryWithAccount(library, { startingForm: form });
  expect(merged?.startingForm).toEqual(form);
  expect(library.startingForm).toBeNull();
});
