import "fake-indexeddb/auto";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import {
  handlePlanRecords,
  type PlanRecordRow,
} from "../../server/api/_lib/planRecords.js";
import { startBlocker } from "./PreRide.js";

const mod = await import("./accountPlans.js").catch(() => undefined);
const cache = await import("./accountCache.js");

afterEach(() => onlineManager.setOnline(true));

const NOW = 1_800_000_000_000;

const account = (initial: PlanRecordRow[] = []) => {
  const rows = new Map(initial.map((r) => [r.date, r]));
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    const method = init?.method ?? "GET";
    const id = u.searchParams.get("id");
    calls.push(method);
    const reply = await handlePlanRecords(
      {
        method,
        authorization: new Headers(init?.headers).get("Authorization") ?? "",
        query: id === null ? {} : { id },
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        now: NOW,
      },
      {
        auth: { verify: async (t) => (t === "tok" ? { userId: "u1" } : null) },
        db: {
          list: async () => [...rows.values()],
          put: async (_u, r) => void rows.set(r.date, r),
          remove: async (_u, d) => void rows.delete(d),
        },
      },
    );
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  return { fetcher, rows, calls };
};

const row = (date: string, name: string): PlanRecordRow => ({
  date,
  name,
  text: "-10m 75%",
  load: null,
  at: NOW - 1000,
});
const plan = (date: string, name: string) => ({
  date,
  name,
  text: "-10m 75%",
  load: null,
});

it("1096-S1 the screen opens online and shows the Plans from the account's answer", async () => {
  const api = account([row("2026-12-01", "Tempo"), row("2026-12-02", "Rest")]);
  const client = new QueryClient();
  await client.fetchQuery({
    queryKey: ["plans"],
    queryFn: () => mod?.fetchAccountPlans(api.fetcher, "tok"),
  });
  expect(
    client.getQueryData<{ name: string }[]>(["plans"])?.map((p) => p.name),
  ).toEqual(["Tempo", "Rest"]);
});

it("1096-S2 add, move and remove go straight to the account and another device sees them at its next open", async () => {
  const api = account([row("2026-12-01", "Tempo")]);
  const client = new QueryClient();
  const save = mod?.savePlanOptions(client, api.fetcher, "tok", () => NOW);
  await save?.mutationFn?.({ kind: "put", plan: plan("2026-12-03", "New") });
  await save?.mutationFn?.({ kind: "remove", date: "2026-12-01" });
  await save?.mutationFn?.({ kind: "put", plan: plan("2026-12-02", "Tempo") });
  const other = await mod?.fetchAccountPlans(api.fetcher, "tok");
  expect(other?.map((p) => `${p.date} ${p.name}`).sort()).toEqual([
    "2026-12-02 Tempo",
    "2026-12-03 New",
  ]);
});

it("1096-S3 with no connection the control says it needs one, nothing is queued, and the cache still shows", async () => {
  const api = account([row("2026-12-01", "Tempo")]);
  const client = new QueryClient();
  client.setQueryData(["plans"], [plan("2026-12-01", "Tempo")]);
  onlineManager.setOnline(false);
  const save = mod?.savePlanOptions(client, api.fetcher, "tok", () => NOW);
  expect(save?.networkMode).toBe("always");
  const failure = await save
    ?.mutationFn?.({ kind: "remove", date: "2026-12-01" })
    .catch((e: Error) => e.message);
  expect(failure).toBe("Needs a connection to save");
  expect(api.calls).toEqual([]);
  expect(client.getMutationCache().getAll()).toEqual([]);
  expect(api.rows.size).toBe(1);
  expect(client.getQueryData<{ name: string }[]>(["plans"])?.[0]?.name).toBe(
    "Tempo",
  );
});

it("1096-S4 offline with this week's Plans cached, today's Plan shows and can be ridden", async () => {
  const first = new QueryClient();
  first.setQueryData(
    ["plans"],
    [plan("2026-12-07", "Sweet Spot"), plan("2026-12-08", "Rest")],
  );
  await cache
    .answerPersister("s4p")
    .persistClient(cache.persistedAnswers(first));
  onlineManager.setOnline(false);
  const cached = (await mod?.cachedPlans("s4p")) ?? [];
  const today = mod?.planForDay(cached, "2026-12-07");
  expect(today?.name).toBe("Sweet Spot");
  expect(startBlocker(null, true)).toBeNull();
});
