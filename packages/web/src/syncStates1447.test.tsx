import "fake-indexeddb/auto";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { Ride, simulatedTurbo } from "@turbo/core";
import { IDBFactory } from "fake-indexeddb";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App.js";
import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import { SignInGate } from "./SignInGate.js";
import { indexedDbRideFileStore } from "./storage.js";
import { STORAGE_WARNING_MESSAGE } from "./storageWarning.js";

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

let upload: { status: number; body: unknown } = { status: 200, body: {} };
beforeEach(() => {
  installDom();
  Object.assign(globalThis, { indexedDB: new IDBFactory() });
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_test_1447");
  onlineManager.setOnline(true);
  upload = { status: 200, body: { ok: true, version: 1 } };
  const kept: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    async (_url: unknown, init?: { method?: string; body?: unknown }) => {
      if (init?.method === "PUT") {
        if (upload.status === 200) kept.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify(upload.body), {
          status: upload.status,
        });
      }
      return new Response(
        JSON.stringify({
          rides: String(_url).includes("/api/calendar") ? kept : [],
          plans: [],
          days: [],
        }),
      );
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  authModule.resetAuthForTests?.();
});

const signedIn: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const settle = async () => {
  for (let i = 0; i < 80; i++)
    await act(async () => {
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(10);
      await new Promise((r) => setImmediate(r));
    });
};

const queue = async (id: string) =>
  (await indexedDbDeviceStore<unknown>()).outbox.save("rides.sendQueue", [
    { id, failures: 0, lastTriedAt: 0 },
  ]);

const hold = async (name: string) => {
  const store = await indexedDbRideFileStore(() => {});
  let now = new Date().setHours(10, 0, 0, 0);
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file("r1"),
    id: "r1",
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
};

const mount = async (client: AuthClient) => {
  authModule.resetAuthForTests?.(async () => client);
  localStorage.setItem("browser-owner", "u1");
  localStorage.setItem("account-id", "u1");
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("no host");
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: {
              queries: { retry: false, queryFn: async () => ({}) },
            },
          })
        }
      >
        <MemoryRouter initialEntries={["/calendar"]}>
          <SignInGate>
            <App />
          </SignInGate>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  await settle();
  return { host, text: () => host.textContent };
};

it("1447-S1 a Ride waiting on a 503 shows Waiting to upload and then saved to your account after the app opens again", async () => {
  await hold("Evening");
  await queue("r1");
  upload = { status: 503, body: {} };
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const app = await mount(signedIn);
  expect(app.text()).toContain("Waiting to upload");
  upload = { status: 200, body: { ok: true, version: 1 } };
  const again = await mount(signedIn);
  for (let i = 0; i < 40; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
  }
  await settle();
  expect(again.text()).toContain("saved to your account");
  expect(again.text()).not.toContain("Waiting to upload");
});

const refuse = () => {
  upload = {
    status: 422,
    body: { error: "That time is in the future." },
  };
};

it("1447-S2 a refused Ride shows its reason on the Calendar card", async () => {
  await hold("Evening");
  refuse();
  const app = await mount(signedIn);
  expect(app.text()).toContain("Refused: That time is in the future.");
});

it("1447-S3 a Ride refused by a 422 stays on the Calendar when the account range loads without it", async () => {
  await hold("Evening");
  refuse();
  const app = await mount(signedIn);
  await settle();
  expect(app.text()).toContain("Evening");
  expect(app.text()).toContain("Refused: That time is in the future.");
});

it("1808-S2 with no user on this device the held Ride shows Waiting to upload, not Not signed in", async () => {
  await hold("Evening");
  await queue("r1");
  upload = { status: 503, body: {} };
  const first = await mount(signedIn);
  expect(first.text()).toContain("Waiting to upload");
  authModule.resetAuthForTests?.(async () => ({
    ...signedIn,
    user: () => null,
    token: async () => null,
  }));
  localStorage.setItem("browser-owner", "u1");
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("no host");
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: {
              queries: { retry: false, queryFn: async () => ({}) },
            },
          })
        }
      >
        <MemoryRouter initialEntries={["/calendar"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  await settle();
  expect(host.textContent).toContain("Evening");
  expect(host.textContent).toContain("Waiting to upload");
  expect(host.textContent).not.toContain("Not signed in on this device");
});

const keepNothing = () =>
  vi.stubGlobal("navigator", {
    storage: { persisted: async () => false, persist: async () => false },
  });

const occurrences = (text: string, part: string) => text.split(part).length - 1;

it("1775-S1 a Ride in the upload queue shows the storage warning once", async () => {
  keepNothing();
  await queue("r1");
  const app = await mount({ ...signedIn, token: async () => null });
  expect(occurrences(app.text(), STORAGE_WARNING_MESSAGE)).toBe(1);
});

it("1775-S2 a Ride only in the old Rides module's list shows no storage warning", async () => {
  keepNothing();
  await (await indexedDbDeviceStore<unknown>()).outbox.save("rides.uploads", [
    { id: "r2", failures: 0, lastTriedAt: 0 },
  ]);
  const app = await mount({ ...signedIn, token: async () => null });
  expect(occurrences(app.text(), STORAGE_WARNING_MESSAGE)).toBe(0);
});

it("2082-S1 a storage answer that arrives after the uploads finished never brings the message back", async () => {
  await hold("Evening");
  await queue("r1");
  upload = { status: 200, body: { ok: true, version: 1 } };
  let answer: (v: boolean) => void = () => undefined;
  const held = new Promise<boolean>((resolve) => {
    answer = resolve;
  });
  vi.stubGlobal("navigator", {
    storage: { persisted: () => held, persist: async () => false },
  });
  const app = await mount(signedIn);
  await settle();
  expect(app.text()).toContain("saved to your account");
  expect(
    await (await indexedDbDeviceStore<unknown>()).outbox.load(
      "rides.sendQueue",
    ),
  ).toEqual([]);
  answer(false);
  await settle();
  expect(occurrences(app.text(), STORAGE_WARNING_MESSAGE)).toBe(0);
});
