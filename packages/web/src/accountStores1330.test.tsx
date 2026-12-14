import "fake-indexeddb/auto";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { IDBFactory } from "fake-indexeddb";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App.js";
import {
  accountAnnouncer,
  rememberAccountId,
  rememberedAccountId,
} from "./accountIdentity.js";
import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import { indexedDbLibraryStore, indexedDbRideFileStore } from "./storage.js";
import { TAKEOVER_KEY } from "./takeover.js";

vi.setConfig({ testTimeout: 60_000 });

class FakeNode {
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, unknown> = { setProperty() {}, removeProperty() {} };
  nodeType = 1;
  options: FakeNode[] = [];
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

const installDom = () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    document: new FakeDocument(),
    window: globalThis,
    scrollTo: () => {},
    location: { search: "", pathname: "/", href: "http://localhost/" },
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

const LIB = "browser-turbo-controller";
const DEV = "browser-turbo-controller-device-store";
const opened: string[] = [];
const count = (name: string) => opened.filter((n) => n === name).length;
const names = async () =>
  (await indexedDB.databases()).map((d) => d.name ?? "").sort();

beforeEach(() => {
  installDom();
  const factory = new IDBFactory();
  const open = factory.open.bind(factory);
  factory.open = (name: string, version?: number) => {
    opened.push(name);
    return open(name, version);
  };
  opened.length = 0;
  Object.assign(globalThis, { indexedDB: factory });
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_test_1330");
  onlineManager.setOnline(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  authModule.resetAuthForTests?.();
});

const workout = (id: string, name: string) => ({
  id,
  name,
  text: "-10m 75%",
  createdAt: 1,
  updatedAt: 1,
});
const plan = (date: string, name: string) => ({
  date,
  name,
  text: "-10m 75%",
  load: 80,
});

const testAuth = (initial: string | null, loaded?: Promise<never>) => {
  let user = initial;
  const announce = accountAnnouncer(rememberedAccountId());
  const client: AuthClient = {
    user: () => (user ? { id: user, name: null, email: null } : null),
    token: async () => "tok",
    signInWithGoogle: async () => {},
    sendEmailCode: async () => {},
    verifyEmailCode: async () => {},
    signOut: async () => {},
  };
  authModule.resetAuthForTests?.(() => loaded ?? Promise.resolve(client));
  return {
    as: async (id: string | null) => {
      user = id;
      await act(async () => {
        announce(id);
      });
      await settle();
      await settle();
    },
  };
};

const settle = async () => {
  for (let i = 0; i < 80; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
};

const isElement = (n: unknown): n is Element => n instanceof FakeNode;

const until = async (ready: () => boolean) => {
  for (let i = 0; i < 200 && !ready(); i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
};

const mount = async (path = "/workouts") => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("offline");
    }),
  );
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const render = () =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
  await render();
  await settle();
  return { host, client, render };
};

const seed = async (area: string | undefined) => {
  const lib = await indexedDbLibraryStore(area);
  await lib.putWorkout(workout(`w-${area}`, `Workout of ${area}`));
  await lib.putPlan(plan("2026-12-20", `Plan of ${area}`));
  const files = await indexedDbRideFileStore(() => {}, area);
  files.file(`r-${area}`).append(`line of ${area}`);
  await settle();
};

it("1330-S1 B sees none of A's data after A signs out and B signs in with no reload", async () => {
  rememberAccountId("a");
  localStorage.setItem(
    TAKEOVER_KEY,
    JSON.stringify({ account: "a", done: true }),
  );
  await seed("a");
  const auth = testAuth("a");
  const { host } = await mount();
  await until(() => host.textContent.includes("Workout of a"));
  expect(host.textContent).toContain("Workout of a");
  await auth.as(null);
  await auth.as("b");
  expect(host.textContent).not.toContain("Workout of a");
  expect(await names()).toContain(`${LIB}@b`);
  const bFiles = await indexedDbRideFileStore(() => {}, "b");
  expect(await bFiles.ids()).toEqual([]);
  const bLib = await indexedDbLibraryStore("b");
  expect(await bLib.listWorkouts()).toEqual([]);
  expect(await bLib.listPlans()).toEqual([]);
  const aFiles = await indexedDbRideFileStore(() => {}, "a");
  expect(await aFiles.ids()).toEqual(["r-a"]);
  expect(count(`${LIB}@b`)).toBeGreaterThanOrEqual(1);
  const before = count(`${LIB}@b`);
  await settle();
  expect(count(`${LIB}@b`) - before).toBe(0);
  expect(count(`${DEV}@b`)).toBeGreaterThanOrEqual(1);
});

it("1330-S3 a remembered account opens its own stores with no network", async () => {
  rememberAccountId("a");
  localStorage.setItem(
    TAKEOVER_KEY,
    JSON.stringify({ account: "a", done: true }),
  );
  await seed("a");
  testAuth("a", new Promise(() => {}));
  const { host } = await mount();
  await until(() => host.textContent.includes("Workout of a"));
  expect(host.textContent).toContain("Workout of a");
  expect(await names()).not.toContain(LIB);
  expect(count(LIB)).toBe(0);
});

it("1330-S4 the takeover moves the older data to the first account and B sees none", async () => {
  await seed(undefined);
  const auth = testAuth("a");
  const { host } = await mount();
  await until(() => host.textContent.includes("Workout of undefined"));
  expect(host.textContent).toContain("Workout of undefined");
  expect(JSON.parse(localStorage.getItem(TAKEOVER_KEY) ?? "{}")).toEqual({
    account: "a",
    done: true,
  });
  await auth.as(null);
  await auth.as("b");
  expect(host.textContent).not.toContain("Workout of undefined");
  const bFiles = await indexedDbRideFileStore(() => {}, "b");
  expect(await bFiles.ids()).toEqual([]);
});

it("1330-S2 A's data is back when A signs in again, and B's answers never reach A", async () => {
  rememberAccountId("a");
  localStorage.setItem(
    TAKEOVER_KEY,
    JSON.stringify({ account: "a", done: true }),
  );
  await seed("a");
  const aLines = await (await indexedDbRideFileStore(() => {}, "a")).read(
    "r-a",
  );
  const auth = testAuth("a");
  const { host } = await mount();
  await auth.as(null);
  await auth.as("b");
  await auth.as(null);
  await auth.as("a");
  await until(() => host.textContent.includes("Workout of a"));
  expect(host.textContent).toContain("Workout of a");
  expect(
    await (await indexedDbRideFileStore(() => {}, "a")).read("r-a"),
  ).toEqual(aLines);
  const dev = await indexedDbDeviceStore<unknown>(undefined, "a");
  expect(await dev.load("rides")).toEqual([]);
});
