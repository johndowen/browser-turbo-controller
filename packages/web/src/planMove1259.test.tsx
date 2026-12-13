import "fake-indexeddb/auto";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { act, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import {
  type AccountPlan,
  accountPlanLibrary,
  PLANS_KEY,
  useAccountPlans,
  useSavePlan,
} from "./accountPlans.js";
import { dayLabel } from "./format.js";
import { movePlanTo } from "./planning.js";

const OLD = "2026-11-16";
const NEW = "2026-11-17";
const PLAN: AccountPlan = {
  date: OLD,
  name: "Planned hour",
  text: "-10m 75%",
  load: null,
};

const planOf = (init?: RequestInit): AccountPlan =>
  JSON.parse(String(init?.body));
const plansIn = (data: unknown): AccountPlan[] =>
  Array.isArray(data) ? data : [];

const isElement = (v: unknown): v is Element => typeof v === "object";

function world(failing: "none" | "put" | "delete") {
  const rows = new Map<string, AccountPlan>([[OLD, PLAN]]);
  const log: string[] = [];
  const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(url), "http://x");
    const method = init?.method ?? "GET";
    const id = u.searchParams.get("id");
    log.push(
      method === "PUT"
        ? `PUT ${planOf(init).date}`
        : method === "DELETE"
          ? `DELETE ${id}`
          : `GET ${u.pathname}`,
    );
    if (method === "PUT") {
      const p = planOf(init);
      if (failing === "put" && p.date === NEW)
        return new Response("{}", { status: 500 });
      rows.set(p.date, p);
      return new Response("{}");
    }
    if (method === "DELETE") {
      if (failing === "delete") return new Response("{}", { status: 500 });
      rows.delete(String(id));
      return new Response("{}");
    }
    return new Response(JSON.stringify({ plans: [...rows.values()] }));
  }) satisfies typeof fetch;
  return { fetcher, log };
}

function Probe({
  base,
  out,
  token,
}: {
  base: Library;
  out: { lib: Library | null };
  token: () => Promise<string | null>;
}) {
  const plans = useAccountPlans(token);
  const save = useSavePlan(token);
  out.lib = useMemo(
    () =>
      plans
        ? accountPlanLibrary(base, plans, (c) => save.mutateAsync(c))
        : null,
    [plans, save.mutateAsync, base],
  );
  return null;
}

async function setup(failing: "none" | "put" | "delete") {
  const w = world(failing);
  vi.stubGlobal("fetch", w.fetcher);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("HTMLIFrameElement", class {});
  const client = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
  client.setQueryData(PLANS_KEY, [PLAN]);
  const seen: AccountPlan[][] = [];
  client.getQueryCache().subscribe((e) => {
    if (e.query.queryKey[0] === "plans")
      seen.push([...plansIn(e.query.state.data)]);
  });
  const base = await Library.open(memoryLibraryStore(), () => "w1");
  const token = async () => "tok";
  const out: { lib: Library | null } = { lib: null };
  const host = {
    nodeType: 1,
    nodeName: "div",
    tagName: "DIV",
    namespaceURI: "http://www.w3.org/1999/xhtml",
    childNodes: [],
    ownerDocument: {
      nodeType: 9,
      activeElement: null,
      defaultView: globalThis,
      addEventListener() {},
      removeEventListener() {},
    },
    addEventListener() {},
    removeEventListener() {},
    appendChild() {},
    removeChild() {},
    insertBefore() {},
  };
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe base={base} out={out} token={token} />
      </QueryClientProvider>,
    );
  });
  return {
    client,
    seen,
    log: w.log,
    lib: () => {
      if (!out.lib) throw new Error("no library");
      return out.lib;
    },
    done: async () => {
      await act(async () => root.unmount());
      client.clear();
      client.unmount();
      vi.unstubAllGlobals();
    },
  };
}

const both = (v: AccountPlan[]) =>
  v.some((p) => p.date === OLD) && v.some((p) => p.date === NEW);

it("1259-S1 a moved plan is never on both days and the PUT comes before the DELETE", async () => {
  const s = await setup("none");
  s.log.length = 0;
  const result = await act(() => s.lib().movePlan(OLD, NEW));
  expect(result.ok).toBe(true);
  expect(s.seen.some(both)).toBe(false);
  expect(s.log.slice(0, 2)).toEqual([`PUT ${NEW}`, `DELETE ${OLD}`]);
  await act(async () => {});
  expect(
    s.client.getQueryData<AccountPlan[]>(PLANS_KEY)?.map((p) => p.date),
  ).toEqual([NEW]);
  expect(s.seen.some(both)).toBe(false);
  await s.done();
});

it("1259-S2 a refused DELETE leaves the plan on the new day only and says so", async () => {
  const s = await setup("delete");
  const outcome = await act(() =>
    movePlanTo(s.lib(), OLD, NEW, async () => false),
  );
  expect(!outcome.ok && outcome.message).toContain(dayLabel(OLD));
  expect(!outcome.ok && outcome.message).not.toContain("Moved to");
  expect(
    s.client.getQueryData<AccountPlan[]>(PLANS_KEY)?.map((p) => p.date),
  ).toEqual([NEW]);
  expect(s.seen.some(both)).toBe(false);
  await s.done();
});

it("1259-S3 a refused PUT sends no DELETE and keeps the old day", async () => {
  const s = await setup("put");
  const result = await act(() => s.lib().movePlan(OLD, NEW));
  expect(!result.ok && result.message).toBe("/api/records-plans 500");
  expect(s.log.some((l) => l.startsWith("DELETE"))).toBe(false);
  expect(
    s.client.getQueryData<AccountPlan[]>(PLANS_KEY)?.map((p) => p.date),
  ).toEqual([OLD]);
  await s.done();
});

it("1259-S4 a refused PUT leaves the old day and sends no DELETE", async () => {
  const s = await setup("put");
  const result = await act(() => s.lib().movePlan(OLD, NEW));
  expect(!result.ok && result.message).toBe("/api/records-plans 500");
  expect(s.log.some((l) => l.startsWith("DELETE"))).toBe(false);
  expect(
    s.client.getQueryData<AccountPlan[]>(PLANS_KEY)?.map((p) => p.date),
  ).toEqual([OLD]);
  await s.done();
});
