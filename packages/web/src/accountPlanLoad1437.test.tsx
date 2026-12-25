import { AccountCalendar } from "./AccountCalendar.js";
import { fetchAccountSettings, libraryWithAccount } from "./accountSettings.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";
import "fake-indexeddb/auto";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { IDBFactory } from "fake-indexeddb";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";

class FakeNode {
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, unknown> = { setProperty() {}, removeProperty() {} };
  nodeType = 1;
  get options(): FakeNode[] {
    return this.childNodes.filter((c) => c.nodeName === "option");
  }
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

const auth: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const noop = () => undefined;
let plansPending = false;
let settings: { key: string; value: number }[] = [];
let plans: { date: string; name: string; text: string; load: number | null }[] =
  [];

beforeEach(() => {
  installDom();
  Object.assign(globalThis, { indexedDB: new IDBFactory() });
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_test_1437");
  authModule.resetAuthForTests?.(async () => auth);
  onlineManager.setOnline(true);
  settings = [];
  plans = [];
  plansPending = false;
  vi.stubGlobal("fetch", async (url: string) => {
    if (String(url).includes("records-settings"))
      return new Response(JSON.stringify({ settings }));
    if (plansPending && String(url).includes("records-plans"))
      return new Promise<Response>(() => undefined);
    if (String(url).includes("records-plans"))
      return new Response(JSON.stringify({ plans }));
    return new Response(JSON.stringify({ rides: [] }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  authModule.resetAuthForTests?.();
});

const settle = async () => {
  for (let i = 0; i < 60; i++)
    await act(async () => {
      await Promise.resolve();
    });
};

const stored = () => Library.open(memoryLibraryStore(), () => "x");
const account = async (ftp: number | null) =>
  libraryWithAccount(await stored(), ftp === null ? {} : { ftp });

const calendar = (library: Library): ReactElement => (
  <AccountCalendar
    waiting={waitingRidesFrom(memoryRideFileStore())}
    commands={rideCommandsFrom(memoryRideFileStore())}
    library={library}
    refreshKey={0}
    startingForm={null}
    onOpenSettings={noop}
    onStartRide={noop}
    narrow={false}
    today="2026-12-10"
  />
);

const isElement = (n: unknown): n is Element => n instanceof FakeNode;

const mount = async (library: Library, seeded: boolean) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  if (seeded) client.setQueryData(["settings"], { ftp: 276 });
  const host = new FakeNode("div");
  const hostElement: unknown = host;
  if (!isElement(hostElement)) throw new Error("host is not an element");
  const root = createRoot(hostElement);
  const render = async (lib: Library) => {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          {calendar(lib)}
        </QueryClientProvider>,
      );
    });
    await settle();
  };
  await render(library);
  const openPlanAhead = async () => {
    const key = (n: FakeNode) =>
      Object.keys(n).find((k) => k.startsWith("__reactProps$"));
    const b = host.find(
      (n) => n.nodeName === "button" && n.textContent.startsWith("Plan ahead"),
    );
    const k = b && key(b);
    const props: unknown = k && b ? Reflect.get(b, k) : {};
    const click =
      props instanceof Object ? Reflect.get(props, "onClick") : null;
    if (typeof click !== "function") throw new Error("no Plan ahead button");
    await act(async () => {
      click();
    });
    await settle();
  };
  return { text: () => host.textContent, render, openPlanAhead, client };
};

const STEADY = {
  date: "2026-12-22",
  name: "Steady",
  text: "-60m 100%",
  load: null,
};
const MISSING = "Your FTP is not set";

it("1437-S1 with the account FTP 276 a Plan stored without a Load shows Load 100", async () => {
  plans = [STEADY];
  const m = await mount(await account(276), false);
  await m.openPlanAhead();
  expect(m.text()).toContain("Load 100");
  expect(m.text()).not.toContain(MISSING);
  expect(m.text()).not.toContain("Load: set your FTP");
});

it("1437-S2 with no FTP the message shows and the card says to set it", async () => {
  plans = [STEADY];
  const m = await mount(await account(null), false);
  await m.openPlanAhead();
  expect(m.text()).toContain(
    "Your FTP is not set, so Planned Workouts have no Load and no percent achieved yet",
  );
  expect(m.text()).toContain("Load: set your FTP");
  expect(m.text()).toContain("Planned Load");
});

it("1437-S3 changing the account FTP from 276 to 280 changes the Load shown", async () => {
  plans = [{ date: "2026-12-22", name: "Watts", text: "-60m 250w", load: 99 }];
  const m = await mount(await account(276), false);
  await m.openPlanAhead();
  expect(m.text()).toContain("Load 82");
  expect(m.text()).not.toContain("Load 99");
  await m.render(await account(280));
  expect(m.text()).toContain("Load 80");
  expect(m.text()).not.toContain("Load 82");
  expect(m.text()).not.toContain("Load 99");
  expect(m.text()).not.toContain(MISSING);
});

it("1437-S4 the FTP fetched from /api/records-settings reaches the Calendar's Plan Loads", async () => {
  plans = [STEADY];
  settings = [{ key: "ftp", value: 276 }];
  const m = await mount(await account(null), false);
  const fetched = await fetchSettings(m.client);
  await m.render(libraryWithAccount(await stored(), fetched));
  await m.openPlanAhead();
  expect(m.text()).toContain("Load 100");
  expect(m.text()).not.toContain(MISSING);
  expect(m.text()).not.toContain("Load: set your FTP");
});

const fetchSettings = (client: QueryClient) =>
  client.fetchQuery({
    queryKey: ["settings"],
    queryFn: () => fetchAccountSettings(fetch, "tok"),
  });

const deviceTempo = async () => {
  const lib = await stored();
  await lib.planWorkout("2026-12-22", "Device Tempo", "-60m 100%");
  return libraryWithAccount(lib, { ftp: 276 });
};

it("1963-S1 while the account's plans load Plan ahead shows no device plan", async () => {
  plansPending = true;
  const m = await mount(await deviceTempo(), false);
  await m.openPlanAhead();
  expect(m.text()).toContain("Loading your Planned Workouts…");
  expect(m.text()).not.toContain("Device Tempo");
});

it("1963-S2 offline with no kept answer no plan shows, then the kept answer does", async () => {
  onlineManager.setOnline(false);
  const m = await mount(await deviceTempo(), false);
  await m.openPlanAhead();
  expect(m.text()).toContain("Your Planned Workouts show once you are online.");
  expect(m.text()).not.toContain("Device Tempo");
  m.client.setQueryData(["plans"], [{ ...STEADY, name: "Account Ramp" }]);
  await m.render(await deviceTempo());
  expect(m.text()).toContain("Account Ramp");
  expect(m.text()).not.toContain("Device Tempo");
  expect(m.text()).not.toContain(
    "Your Planned Workouts show once you are online.",
  );
  onlineManager.setOnline(true);
});
