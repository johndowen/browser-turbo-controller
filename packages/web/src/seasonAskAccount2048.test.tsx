import "fake-indexeddb/auto";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { IDBFactory } from "fake-indexeddb";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App.js";
import { answerPersister, persistedAnswers } from "./accountCache.js";
import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";
import { indexedDbLibraryStore } from "./storage.js";

class FakeNode {
  childNodes: FakeNode[] = [];
  options: FakeNode[] = [];
  selectedOptions: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, unknown> = { setProperty() {}, removeProperty() {} };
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
  querySelector(_selector: string): FakeNode | null {
    return null;
  }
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
  documentElement = Object.assign(new FakeNode("html"), { dataset: {} });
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

const isElement = (value: unknown): value is Element =>
  value instanceof FakeNode;

const installDom = () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    document: new FakeDocument(),
    window: globalThis,
    scrollTo() {},
    scrollY: 0,
    location: { search: "", hash: "", pathname: "/" },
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
    HTMLElement: class {},
    IS_REACT_ACT_ENVIRONMENT: true,
  });
};

beforeEach(() => {
  installDom();
  Object.assign(globalThis, { indexedDB: new IDBFactory() });
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_test_1341");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  authModule.resetAuthForTests?.();
});

const ASK = "What are you training for this season?";
const auth: AuthClient = {
  user: () => ({ id: "A", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};
const turn = () =>
  act(async () => {
    await new Promise((r) => setImmediate(r));
  });
const until = async (done: () => boolean) => {
  for (let i = 0; i < 2000 && !done(); i++) await turn();
};

const setup = async (answer: unknown) => {
  localStorage.setItem("browser-owner", "A");
  const lib = await indexedDbLibraryStore();
  await lib.putWorkout({ id: "wa", name: "Alpha ride", text: "-5m 50%" });
  await lib.putProfile({ ftp: 180 });
  const old = new QueryClient();
  old.setQueryData(["settings"], { ftp: 250 }, { updatedAt: 1 });
  await answerPersister().persistClient(persistedAnswers(old));
  let release: () => void = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  let sent = false;
  vi.stubGlobal("fetch", async (url: string) => {
    if (String(url).includes("/api/records-settings")) {
      sent = true;
      await held;
      return new Response(JSON.stringify(answer), { status: 200 });
    }
    throw new Error("offline");
  });
  authModule.resetAuthForTests?.(async () => auth);
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("no host");
  const root = createRoot(host);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/workouts"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  await until(() => host.textContent.includes("Workout library") && sent);
  return { text: () => host.textContent, release, client };
};

it("2048-S1 the question stays away when the account answers that it was asked", async () => {
  const app = await setup({
    settings: [
      { key: "ftp", value: 250, at: 5 },
      { key: "seasonPlanAsked", value: true, at: 5 },
    ],
  });
  expect(app.text()).toContain("Workout library");
  expect(app.text()).not.toContain(ASK);
  app.release();
  await until(
    () =>
      app.client.getQueryData<{ seasonPlanAsked?: boolean }>(["settings"])
        ?.seasonPlanAsked === true,
  );
  for (let i = 0; i < 50; i++) await turn();
  expect(app.text()).not.toContain(ASK);
});

it("2048-S2 the question opens only once the account has answered without the mark", async () => {
  const app = await setup({ settings: [{ key: "ftp", value: 251, at: 5 }] });
  expect(app.text()).toContain("Workout library");
  expect(app.text()).not.toContain(ASK);
  app.release();
  await until(() => app.text().includes(ASK));
  expect(app.text()).toContain(ASK);
});
