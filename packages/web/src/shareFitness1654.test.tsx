import { QueryClientProvider } from "@tanstack/react-query";
import type { FitnessDay } from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAnswerClient, refreshAnswers } from "./accountAnswers.js";
import { useAccountFitness } from "./accountFitness.js";

const newDay = {
  date: "2026-12-21",
  load: 50,
  fitness: 41,
  fatigue: 35,
  form: 6,
};
const held = (): FitnessDay[] =>
  Array.from({ length: 20 }, (_, i) => ({
    date: `2026-12-${String(i + 1).padStart(2, "0")}`,
    load: 0,
    fitness: 40,
    fatigue: 30,
    form: 10,
  }));

function Probe({
  token,
  k,
}: {
  token: () => Promise<string | null>;
  k: string;
}) {
  useAccountFitness(token, k);
  return null;
}

const isElement = (v: unknown): v is Element =>
  typeof v === "object" && v !== null && Reflect.get(v, "nodeType") === 1;

const host = () => {
  const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {} };
  const node = {
    nodeType: 1,
    nodeName: "div",
    tagName: "DIV",
    ownerDocument: doc,
    addEventListener() {},
    removeEventListener() {},
    childNodes: [],
    appendChild() {},
  };
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    window: globalThis,
    HTMLIFrameElement: class {},
    document: doc,
  });
  const el: unknown = node;
  if (!isElement(el)) throw new Error("no host");
  return createRoot(el);
};

const settle = () =>
  act(async () => {
    for (let i = 0; i < 200; i++) await Promise.resolve();
  });

describe("1654 screens refreshing and opening together", () => {
  const urls: string[] = [];
  const stub = () =>
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ days: [newDay] }));
    });
  afterEach(() => {
    vi.unstubAllGlobals();
    urls.length = 0;
  });

  it("1654-S1 a screen refreshing keeps a whole-history ask whole", async () => {
    stub();
    const client = createAnswerClient(async () => "tok", fetch);
    const open = { fn: () => {} };
    let wait = false;
    const gate = new Promise<void>((r) => {
      open.fn = r;
    });
    const token = async () => {
      if (wait) await gate;
      return "tok";
    };
    const ui = (k: string) => (
      <QueryClientProvider client={client}>
        <Probe token={token} k={k} />
      </QueryClientProvider>
    );
    const root = host();
    await act(async () => root.render(ui("a")));
    await settle();
    client.setQueryData(["fitness"], held());
    urls.length = 0;
    wait = true;
    await act(async () => {
      refreshAnswers(client);
    });
    await act(async () => root.render(ui("b")));
    await act(async () => {
      open.fn();
    });
    await settle();
    expect(urls).toEqual(["/api/fitness"]);
    expect(client.getQueryData(["fitness"])).toEqual([newDay]);
  });

  it("1654-S2 two screens opening together share one ask", async () => {
    stub();
    const client = createAnswerClient(async () => "tok", fetch);
    client.setQueryData(["fitness"], held(), { updatedAt: 0 });
    const token = async () => "tok";
    const root = host();
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Probe token={token} k="a" />
          <Probe token={token} k="a" />
        </QueryClientProvider>,
      ),
    );
    await settle();
    expect(urls).toEqual(["/api/fitness?since=2026-12-20"]);
  });
});
