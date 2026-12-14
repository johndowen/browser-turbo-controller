import "fake-indexeddb/auto";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  Ride,
  type RideFileStore,
  type RideUpload,
  simulatedTurbo,
} from "@turbo/core";
import { IDBFactory } from "fake-indexeddb";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountCalendar } from "./AccountCalendar.js";
import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import { startRidesSync } from "./ridesSync.js";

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

const isElement = (value: unknown): value is Element =>
  value instanceof FakeNode;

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

const UPLOADS = "rides.uploads";
const UPLOAD_TIMES = "rides.uploadedAt";
const _DAY = 86_400_000;
const TODAY = "2026-12-10";
const at = new Date(2026, 11, 10, 12).getTime();

let clock = 0;
beforeEach(() => {
  installDom();
  Object.assign(globalThis, { indexedDB: new IDBFactory() });
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_test_1191");
  vi.spyOn(Date, "now").mockImplementation(() => clock);
  onlineManager.setOnline(true);
  clock = 900;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  authModule.resetAuthForTests?.();
});

const auth: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const recorded = (store: RideFileStore, id: string, name: string) => {
  let now = at;
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file(id),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
};

const _outdoor = (store: RideFileStore, identity: string) =>
  store.file(`outdoor:${identity}`).append(
    JSON.stringify({
      type: "outdoor-ride",
      ts: at,
      ride: {
        identity,
        startedAt: at,
        samples: [],
        summary: {
          durationSeconds: 1800,
          elapsedSeconds: 1800,
          averagePower: 150,
          averageHeartRate: null,
          averageCadence: null,
          maxPower: null,
          maxHeartRate: null,
          averageSpeed: null,
          distanceMeters: null,
        },
        load: { load: 40, method: "power", ftp: 200, thresholdHeartRate: null },
        name: "Outdoor spin",
      },
    }),
  );

const entry = (id: string, failures = 0) => ({
  id,
  failures,
  lastTriedAt: 0,
});
const device = () => indexedDbDeviceStore<RideUpload>();
const _setUploads = async (ids: string[]) =>
  (await device()).outbox.save(
    UPLOADS,
    ids.map((i) => entry(i)),
  );
const _setUploadTime = async (id: string, time: number) =>
  (await device()).outbox.save(UPLOAD_TIMES, [entry(id, time)]);

const accountRide = (id: string, name: string) => ({
  id,
  name,
  startedAt: at,
  durationSeconds: 1800,
  load: 40,
  summary: null,
});
const planFor = (name: string) => ({
  date: TODAY,
  name,
  text: "-10m 75%",
  load: 80,
});

interface Answer {
  rides?: ReturnType<typeof accountRide>[];
  plans?: ReturnType<typeof planFor>[];
}
const answering =
  (answer: Answer = {}, ran: number[] = []): typeof fetch =>
  async () => {
    ran.push(Date.now());
    return new Response(
      JSON.stringify({ rides: answer.rides ?? [], plans: answer.plans ?? [] }),
    );
  };

const settle = async () => {
  for (let i = 0; i < 60; i++)
    await act(async () => {
      await Promise.resolve();
    });
};

const mount = async (
  store: RideFileStore,
  extra: { justFinishedId?: string; client?: QueryClient } = {},
) => {
  authModule.resetAuthForTests?.(async () => auth);
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const client =
    extra.client ??
    new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  const render = (refreshKey: number, justFinishedId = extra.justFinishedId) =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <AccountCalendar
            rideFiles={store}
            library={library}
            refreshKey={refreshKey}
            startingForm={null}
            onOpenSettings={() => {}}
            onStartRide={() => {}}
            narrow={false}
            today={TODAY}
            justFinishedId={justFinishedId}
          />
        </QueryClientProvider>,
      );
    });
  await render(0);
  await settle();
  return {
    client,
    text: () => host.textContent,
    refresh: async (key: number) => {
      await render(key);
      await settle();
    },
    unmount: () => act(async () => root.unmount()),
  };
};

const count = (text: string, what: string) => text.split(what).length - 1;
const WAITING = "Waiting to upload";
const recordsApi = () => {
  const rows = new Map<string, RideUpload>();
  const puts: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    const id = u.searchParams.get("id");
    if (init?.method === "PUT") {
      const ride: RideUpload = JSON.parse(String(init.body));
      puts.push(ride.id);
      rows.set(ride.id, ride);
      return new Response(JSON.stringify({ ok: true, version: 1 }));
    }
    if (id === null)
      return new Response(
        JSON.stringify({
          rides: [...rows.values()].map(({ lines: _l, ...info }) => ({
            ...info,
            version: 1,
          })),
        }),
      );
    const row = rows.get(id);
    return row
      ? new Response(JSON.stringify({ lines: row.lines }))
      : new Response("{}", { status: 404 });
  };
  return { fetcher, puts };
};

const _syncing = async (
  store: RideFileStore,
  token: string | null,
  api = recordsApi(),
) => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  Object.assign(document, { visibilityState: "visible" });
  const dev = await device();
  const changes: number[] = [];
  const sync = startRidesSync({
    store,
    device: dev,
    load: async () => ({ ...auth, token: async () => token }),
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  sync.subscribe(() => changes.push(1));
  const run = async () => {
    for (let i = 0; i < 40; i++) {
      await vi.advanceTimersByTimeAsync(50);
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  };
  return { dev, sync, api, run, changes };
};

const FAKE = {
  toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
} satisfies {
  toFake: ("setTimeout" | "clearTimeout" | "setInterval" | "clearInterval")[];
};

const world = async (
  store: RideFileStore,
  before: (rides: RideFileStore) => void = () => {},
) => {
  let token: string | null = null;
  let failPut = false;
  const api = recordsApi();
  const fetcher: typeof fetch = async (url, init) =>
    failPut && init?.method === "PUT"
      ? new Response("{}", { status: 500 })
      : api.fetcher(url, init);
  vi.useFakeTimers(FAKE);
  Object.assign(document, { visibilityState: "visible" });
  const dev = await device();
  const sync = startRidesSync({
    store,
    device: dev,
    load: async () => ({ ...auth, token: async () => token }),
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  const run = async () => {
    for (let i = 0; i < 40; i++) {
      await vi.advanceTimersByTimeAsync(50);
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  };
  before(sync.rides);
  await run();
  globalThis.fetch = answering();
  vi.useRealTimers();
  const view = await mount(store);
  vi.useFakeTimers(FAKE);
  return {
    api,
    dev,
    sync,
    view,
    run,
    signIn: () => {
      token = "tok";
    },
    signOut: () => {
      token = null;
    },
    failPuts: (on: boolean) => {
      failPut = on;
    },
  };
};

it("1336-S1 an uploaded Ride's chip clears with no refreshKey change, and a newly queued Ride shows it", async () => {
  const store = memoryRideFileStore();
  const w = await world(store, (r) => recorded(r, "r1", "Evening"));
  expect(count(w.view.text(), "Evening")).toBe(1);
  expect(w.view.text()).toContain(WAITING);
  w.signIn();
  w.sync.trigger(true);
  await w.run();
  await settle();
  expect(w.api.puts).toContain("r1");
  expect((await w.dev.outbox.load(UPLOADS)).length).toBe(0);
  expect(count(w.view.text(), "Evening")).toBe(1);
  expect(w.view.text()).not.toContain(WAITING);
  w.signOut();
  recorded(w.sync.rides, "r2", "Night");
  await w.run();
  await settle();
  expect(count(w.view.text(), "Night")).toBe(1);
  expect(count(w.view.text(), WAITING)).toBe(1);
  await w.view.unmount();
});

it("1336-S1 a Ride the account already confirmed leaves the queue and its chip goes", async () => {
  const store = memoryRideFileStore();
  const w = await world(store, (r) => recorded(r, "r1", "Evening"));
  w.signIn();
  w.sync.trigger(true);
  await w.run();
  expect(w.api.puts).toContain("r1");
  await w.dev.outbox.save(UPLOADS, [entry("r1")]);
  await w.dev.outbox.save(UPLOAD_TIMES, []);
  w.sync.trigger(true);
  await w.run();
  await settle();
  expect((await w.dev.outbox.load(UPLOADS)).length).toBe(0);
  expect(count(w.view.text(), "Evening")).toBe(1);
  expect(w.view.text()).not.toContain(WAITING);
  await w.view.unmount();
});

it("1336-S2 a failed upload keeps the chip and a successful retry clears it", async () => {
  const store = memoryRideFileStore();
  const w = await world(store, (r) => recorded(r, "r1", "Evening"));
  w.failPuts(true);
  w.signIn();
  w.sync.trigger(true);
  await w.run();
  await settle();
  expect((await w.dev.outbox.load(UPLOADS)).map((e) => e.id)).toEqual(["r1"]);
  expect(w.view.text()).toContain(WAITING);
  w.failPuts(false);
  await w.run();
  await w.run();
  await settle();
  expect(w.api.puts).toContain("r1");
  expect((await w.dev.outbox.load(UPLOADS)).length).toBe(0);
  expect(count(w.view.text(), "Evening")).toBe(1);
  expect(w.view.text()).not.toContain(WAITING);
  await w.view.unmount();
});
