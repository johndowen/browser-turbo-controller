import "fake-indexeddb/auto";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { IDBFactory } from "fake-indexeddb";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App.js";
import { answerPersister, persistedAnswers } from "./accountCache.js";
import { accountAnnouncer } from "./accountIdentity.js";
import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import { indexedDbLibraryStore, indexedDbRideFileStore } from "./storage.js";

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
    IS_REACT_ACT_ENVIRONMENT: true,
  });
};

beforeEach(() => {
  installDom();
  Object.assign(globalThis, { indexedDB: new IDBFactory() });
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_test_1341");
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  authModule.resetAuthForTests?.();
});

let current: string | null = null;
const announce = accountAnnouncer(null);
const auth: AuthClient = {
  user: () => (current ? { id: current, name: null, email: null } : null),
  token: async () => null,
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};
const signAs = (id: string | null) =>
  act(async () => {
    current = id;
    announce(id);
    for (let i = 0; i < 80; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 50));
  });

const mount = async (path = "/workouts") => {
  authModule.resetAuthForTests?.(async () => auth);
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
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  return { text: () => host.textContent, root };
};

const names = async () =>
  (await indexedDB.databases()).map((d) => d.name).sort();
const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

const seed = async () => {
  const lib = await indexedDbLibraryStore();
  await lib.putWorkout({ id: "wa", name: "Alpha ride", text: "-5m 50%" });
  await lib.putProfile({ ftp: 180 });
  const answers = new QueryClient();
  answers.setQueryData(["settings"], { ftp: 250, seasonPlanAsked: true });
  await answerPersister().persistClient(persistedAnswers(answers));
  const files = await indexedDbRideFileStore(() => {});
  const f = files.file("r-a");
  for (const l of ["a1", "a2", "a3"]) f.append(l);
  const dev = await indexedDbDeviceStore<{ id: string }>();
  await dev.outbox.save("rides.uploads", [
    { id: "r-a", failures: 0, lastTriedAt: 0 },
  ]);
};

it("1341-S1 the first Rider owns the existing stores and another Rider gets their own", async () => {
  await seed();
  const before = await (await indexedDbRideFileStore(() => {})).read("r-a");
  const app = await mount();
  await signAs("A");
  await flush();
  expect(localStorage.getItem("browser-owner")).toBe("A");
  expect(app.text()).toContain("FTP of 250 W");
  expect((await names()).some((n) => String(n).includes("@"))).toBe(false);

  await signAs("B");
  await flush();
  expect(await names()).toEqual(
    expect.arrayContaining([
      "browser-turbo-controller@B",
      "browser-turbo-controller-device-store@B",
    ]),
  );
  expect(app.text()).not.toContain("FTP of 250 W");
  const b = await indexedDbRideFileStore(() => {}, "B");
  expect(await b.ids()).toEqual([]);
  expect(await (await indexedDbRideFileStore(() => {})).read("r-a")).toEqual(
    before,
  );
  expect((await (await indexedDbLibraryStore()).listWorkouts()).length).toBe(1);

  await signAs("A");
  await flush();
  expect(app.text()).toContain("FTP of 250 W");
  expect(await (await indexedDbRideFileStore(() => {})).read("r-a")).toEqual(
    before,
  );
});

it("1341-S2 offline, A opens the existing stores and B opens their own", async () => {
  await seed();
  localStorage.setItem("browser-owner", "A");
  current = "A";
  let app = await mount();
  await flush();
  expect(app.text()).toContain("FTP of 250 W");
  await act(async () => app.root.unmount());

  current = "B";
  app = await mount();
  await flush();
  expect(app.text()).not.toContain("FTP of 250 W");
  expect(await names()).toContain("browser-turbo-controller-answers@B");
});

it("1814-S2 a device store the browser refuses to open shows one plain message on the Calendar", async () => {
  localStorage.setItem("browser-owner", "A");
  current = "A";
  const real = indexedDB.open.bind(indexedDB);
  vi.spyOn(indexedDB, "open").mockImplementation((name, version) => {
    if (name.startsWith("browser-turbo-controller-device-store"))
      throw new DOMException("Unable to open cursor", "UnknownError");
    return real(name, version);
  });
  const app = await mount("/calendar");
  await flush();
  const text = app.text();
  const message =
    "Storage on this device could not open. Close other tabs of this app, then reload the page.";
  expect(text.split(message).length - 1).toBe(1);
  expect(text).not.toContain("Unable to open cursor");
});
