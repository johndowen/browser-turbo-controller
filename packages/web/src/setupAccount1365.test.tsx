import "fake-indexeddb/auto";
import {
  MutationObserver,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import type { AuthClient } from "./auth.js";
import { SetupFlow } from "./SetupFlow.js";

class FakeNode {
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, string> = {};
  nodeType = 1;
  get ownerDocument(): unknown {
    return Reflect.get(globalThis, "document");
  }
  constructor(
    public nodeName: string,
    public data = "",
  ) {
    this.nodeType = nodeName === "#text" ? 3 : nodeName === "#comment" ? 8 : 1;
  }
  get tagName() {
    return this.nodeName.toUpperCase();
  }
  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }
  get nextSibling(): FakeNode | null {
    const p = this.parentNode;
    return p ? (p.childNodes[p.childNodes.indexOf(this) + 1] ?? null) : null;
  }
  get textContent() {
    return this.nodeType === 3
      ? this.data
      : this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(v: string) {
    this.childNodes = v ? [new FakeNode("#text", v)] : [];
  }
  set nodeValue(v: string) {
    this.data = v;
  }
  get nodeValue() {
    return this.data;
  }
  appendChild(c: FakeNode) {
    return this.insertBefore(c, null);
  }
  insertBefore(c: FakeNode, ref: FakeNode | null) {
    c.parentNode?.removeChild(c);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(c);
    else this.childNodes.splice(i, 0, c);
    c.parentNode = this;
    return c;
  }
  removeChild(c: FakeNode) {
    this.childNodes = this.childNodes.filter((x) => x !== c);
    c.parentNode = null;
    return c;
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = String(v);
  }
  removeAttribute(k: string) {
    delete this.attrs[k];
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  focus() {}
  addEventListener() {}
  removeEventListener() {}
  contains(n: FakeNode | null): boolean {
    return n === this || this.childNodes.some((c) => c.contains(n));
  }
  find(pred: (n: FakeNode) => boolean): FakeNode | null {
    if (pred(this)) return this;
    for (const c of this.childNodes) {
      const f = c.find(pred);
      if (f) return f;
    }
    return null;
  }
}

const listeners = new Map<string, (() => void)[]>();

class FakeDocument extends FakeNode {
  activeElement: FakeNode | null = null;
  defaultView: unknown = globalThis;
  body = new FakeNode("body");
  documentElement = new FakeNode("html");
  constructor() {
    super("#document");
  }
  createElement(name: string) {
    return new FakeNode(name);
  }
  createElementNS(_: string, name: string) {
    return new FakeNode(name);
  }
  createTextNode(text: string) {
    return new FakeNode("#text", text);
  }
  createComment(text: string) {
    return new FakeNode("#comment", text);
  }
}

const installDom = () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    document: new FakeDocument(),
    window: globalThis,
    addEventListener: (type: string, listener: () => void) =>
      void listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    removeEventListener: (type: string, listener: () => void) =>
      void listeners.set(
        type,
        (listeners.get(type) ?? []).filter((x) => x !== listener),
      ),
    dispatchEvent: () => true,
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    HTMLIFrameElement: class {},
    IS_REACT_ACT_ENVIRONMENT: true,
  });
};

afterEach(() => onlineManager.setOnline(true));

type Handlers = Record<string, ((e: unknown) => void) | undefined>;
const isHandlers = (v: unknown): v is Handlers =>
  typeof v === "object" && v !== null;
const propsOf = (n: FakeNode): Handlers => {
  const key = Object.keys(n).find((k) => k.startsWith("__reactProps$"));
  const found: unknown = key ? Reflect.get(n, key) : {};
  return isHandlers(found) ? found : {};
};
const isElement = (value: unknown): value is Element =>
  value instanceof FakeNode;
const all = (n: FakeNode): FakeNode[] => [n, ...n.childNodes.flatMap(all)];

const auth: AuthClient = {
  user: () => ({ id: "u", name: null, email: "a@b.c" }),
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
  token: async () => "tok",
};

const open = async (setUp: boolean) => {
  installDom();
  const puts: { key: string; value: unknown }[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "PUT") puts.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ settings: [] }));
  };
  const library = await Library.open(memoryLibraryStore(), () => "id");
  if (!setUp) await library.completeSetup({ ftp: "200" }, "2026-12-15");
  let done = 0;
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <SetupFlow
          library={library}
          onDone={() => void done++}
          loadAccount={async () => auth}
        />
      </QueryClientProvider>,
    );
  });
  const answer = async (values: string[]) => {
    const inputs = all(host).filter((n) => n.nodeName === "input");
    for (const [i, v] of values.entries())
      await act(async () => {
        propsOf(inputs[i] ?? host).onChange?.({ target: { value: v } });
      });
    const form = all(host).find((n) => n.nodeName === "form") ?? host;
    await act(async () => {
      propsOf(form).onSubmit?.({ preventDefault() {} });
    });
  };
  return { library, puts, host, answer, done: () => done };
};

it("1365-S1 Finish on first-run set-up sends each answer to the account", async () => {
  const s = await open(true);
  expect(s.library.needsSetup).toBe(true);
  await s.answer(["250"]);
  await s.answer(["72.5"]);
  await s.answer(["165"]);
  await s.answer(["40", "35", "2026-12-01"]);
  expect(s.puts.map(({ key, value }) => ({ key, value }))).toEqual([
    { key: "ftp", value: 250 },
    { key: "riderWeight", value: 72.5 },
    { key: "thresholdHeartRate", value: 165 },
    {
      key: "startingForm",
      value: { fitness: 40, fatigue: 35, asOf: "2026-12-01" },
    },
  ]);
  expect(s.library.ftp).toBe(250);
  expect(s.done()).toBe(1);
});

it("1365-S1 offline the device saves but set-up does not close and says it needs a connection", async () => {
  const s = await open(true);
  onlineManager.setOnline(false);
  await s.answer(["250"]);
  await s.answer([""]);
  await s.answer([""]);
  await s.answer(["", "", "2026-12-01"]);
  expect(s.puts).toEqual([]);
  expect(s.library.ftp).toBe(250);
  expect(s.done()).toBe(0);
  const text = all(s.host)
    .map((n) => (n.nodeType === 3 ? n.data : ""))
    .join("|");
  expect(text).toContain("Needs a connection to save");
});

it("1365-S2 running set-up again and finishing sends the changed FTP to the account", async () => {
  const s = await open(false);
  await s.answer(["260"]);
  await s.answer([""]);
  await s.answer([""]);
  await s.answer(["", "", "2026-12-15"]);
  expect(s.puts.map(({ key, value }) => ({ key, value }))).toEqual([
    { key: "ftp", value: 260 },
  ]);
});

it("1365-S4 the device profile is written whatever the account does", async () => {
  const s = await open(true);
  globalThis.fetch = async () => new Response("no", { status: 500 });
  await s.answer(["250"]);
  await s.answer([""]);
  await s.answer([""]);
  await s.answer(["", "", "2026-12-01"]);
  expect(s.library.needsSetup).toBe(false);
  expect(s.library.ftp).toBe(250);
});

it("1365-S3 a Settings FTP change is still one PUT with key ftp, and offline says it needs a connection", async () => {
  const { saveSettingOptions } = await import("./accountSettings.js");
  const sent: { key: string; value: unknown }[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ settings: [] }));
  };
  const client = new QueryClient();
  const save = (value: number) =>
    new MutationObserver(
      client,
      saveSettingOptions(client, fetcher, "tok", () => 1_800_000_000_000),
    )
      .mutate({ key: "ftp", value })
      .then(
        () => "saved",
        (e: unknown) => (e instanceof Error ? e.message : String(e)),
      );
  expect(await save(300)).toBe("saved");
  expect(sent.map(({ key, value }) => ({ key, value }))).toEqual([
    { key: "ftp", value: 300 },
  ]);
  onlineManager.setOnline(false);
  expect(await save(310)).toBe("Needs a connection to save");
  expect(sent).toHaveLength(1);
});
