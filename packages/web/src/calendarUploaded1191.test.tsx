import "fake-indexeddb/auto";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  importedServerId,
  Library,
  listRides,
  localDay,
  memoryLibraryStore,
  memoryRideFileStore,
  Ride,
  type RideFileStore,
  type RideSummary,
  type RideUpload,
  simulatedTurbo,
  trainingCalendar,
} from "@turbo/core";
import { IDBFactory } from "fake-indexeddb";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountCalendar } from "./AccountCalendar.js";
import {
  answerPersister,
  persistedAnswers,
  restoreAnswers,
} from "./accountCache.js";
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
const DAY = 86_400_000;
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

const outdoor = (store: RideFileStore, identity: string) =>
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
const setUploads = async (ids: string[]) =>
  (await device()).outbox.save(
    UPLOADS,
    ids.map((i) => entry(i)),
  );
const setUploadTime = async (id: string, time: number) =>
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

it("1191-S1 a Ride just saved and waiting is listed once with Waiting to upload", async () => {
  globalThis.fetch = answering();
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploads(["r1"]);
  const view = await mount(store);
  expect(count(view.text(), "Evening")).toBe(1);
  expect(view.text()).toContain(WAITING);
});

it("1191-S2 an uploaded Ride the answer requested before the upload lacks is listed once, not waiting", async () => {
  globalThis.fetch = answering();
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploadTime("r1", 1000);
  const view = await mount(store, { justFinishedId: "r1" });
  expect(count(view.text(), "Evening")).toBe(1);
  expect(view.text()).not.toContain(WAITING);
});

it("1191-S3 coming back to the Calendar with no justFinishedId still lists it", async () => {
  globalThis.fetch = answering();
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploadTime("r1", 1000);
  const view = await mount(store);
  expect(count(view.text(), "Evening")).toBe(1);
  expect(view.text()).not.toContain(WAITING);
  expect(view.text()).not.toContain("Just finished");
});

it("1191-S4 a confirmation refetches the range and the late answer without the Ride still lists it", async () => {
  const ran: number[] = [];
  const releases: (() => void)[] = [];
  globalThis.fetch = async () => {
    ran.push(Date.now());
    await new Promise<void>((resolve) => releases.push(resolve));
    return new Response(JSON.stringify({ rides: [], plans: [] }));
  };
  clock = 994;
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploads(["r1"]);
  const view = await mount(store);
  await setUploads([]);
  await setUploadTime("r1", 1000);
  clock = 1000;
  await view.refresh(1);
  expect(ran.some((t) => t >= 1000)).toBe(true);
  clock = 1010;
  await act(async () => {
    for (const release of releases) release();
  });
  await settle();
  expect(count(view.text(), "Evening")).toBe(1);
  expect(view.text()).not.toContain(WAITING);
});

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

const syncing = async (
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

it("1191-S5 the upload time is the device clock, not the finish line's, and the Ride File is unchanged", async () => {
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  const before = [...(await store.read("r1"))];
  const world = await syncing(store, "tok");
  clock = 5000;
  await world.run();
  world.sync.trigger(true);
  await world.run();
  await world.run();
  expect(world.api.puts).toContain("r1");
  const times = await world.dev.outbox.load(UPLOAD_TIMES);
  expect(times.map((e) => [e.id, e.failures])).toEqual([["r1", 5000]]);
  expect([...(await store.read("r1"))]).toEqual(before);
});

it("1191-S6 an outdoor Ride uploaded at 1000 stays listed once against an older answer", async () => {
  globalThis.fetch = answering();
  const store = memoryRideFileStore();
  outdoor(store, "x");
  await setUploadTime("outdoor:x", 1000);
  const view = await mount(store);
  expect(count(view.text(), "Outdoor spin")).toBe(1);
});

it("1191-S7 a later answer that lists the account's entry replaces the local one", async () => {
  globalThis.fetch = answering();
  const store = memoryRideFileStore();
  outdoor(store, "x");
  await setUploadTime("outdoor:x", 1000);
  const view = await mount(store);
  expect(count(view.text(), "Outdoor spin")).toBe(1);
  globalThis.fetch = answering({
    rides: [accountRide(importedServerId("outdoor:x"), "Outdoor spin")],
  });
  clock = 1100;
  await view.refresh(1);
  expect(count(view.text(), "Outdoor spin")).toBe(1);
});

it("1191-S8 a different Workout ridden on a planned day shows the Ride and not the Plan", async () => {
  globalThis.fetch = answering({ plans: [planFor("Tempo")] });
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploadTime("r1", 1000);
  const view = await mount(store);
  const day = trainingCalendar({
    rides: await listRides(store),
    plans: [planFor("Tempo")],
    today: TODAY,
  })
    .weeks.flatMap((w) => w.days)
    .find((d) => d.date === TODAY);
  expect(day?.status).toBe("achieved");
  expect(count(view.text(), "Evening")).toBe(1);
  expect(view.text()).not.toContain("Tempo");
});

it("1191-S9 the Just finished chip shows on the Ride's card", async () => {
  globalThis.fetch = answering({ plans: [planFor("Tempo")] });
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploadTime("r1", 1000);
  const view = await mount(store, { justFinishedId: "r1" });
  expect(count(view.text(), "Just finished")).toBe(1);
  expect(count(view.text(), "Evening")).toBe(1);
});

it("1191-S10 saving a Ride with no token lists it waiting, with no upload time and no fetch", async () => {
  const fetched: string[] = [];
  const api = recordsApi();
  const store = memoryRideFileStore();
  const world = await syncing(store, null, {
    ...api,
    fetcher: async (url, init) => {
      fetched.push(String(url));
      return api.fetcher(url, init);
    },
  });
  globalThis.fetch = answering();
  vi.useRealTimers();
  const view = await mount(store);
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  recorded(world.sync.rides, "r1", "Evening");
  await world.run();
  await view.refresh(1);
  expect(count(view.text(), "Evening")).toBe(1);
  expect(view.text()).toContain(WAITING);
  expect((await world.dev.outbox.load(UPLOADS)).map((e) => e.id)).toEqual([
    "r1",
  ]);
  expect(await world.dev.outbox.load(UPLOAD_TIMES)).toEqual([]);
  expect(fetched).toEqual([]);
});

it("1191-S11 an outdoor Ride waiting under its account id is listed once with Waiting to upload", async () => {
  globalThis.fetch = answering();
  const store = memoryRideFileStore();
  outdoor(store, "x");
  await setUploads([importedServerId("outdoor:x")]);
  const view = await mount(store);
  expect(count(view.text(), "Outdoor spin")).toBe(1);
  expect(view.text()).toContain(WAITING);
});

it("1191-S12 an outdoor Ride the answer lists is listed once, not waiting", async () => {
  globalThis.fetch = answering();
  const store = memoryRideFileStore();
  outdoor(store, "x");
  await setUploads([importedServerId("outdoor:x")]);
  const view = await mount(store);
  expect(view.text()).toContain(WAITING);
  globalThis.fetch = answering({
    rides: [accountRide(importedServerId("outdoor:x"), "Outdoor spin")],
  });
  await view.refresh(1);
  expect(count(view.text(), "Outdoor spin")).toBe(1);
  expect(view.text()).not.toContain(WAITING);
});

it("1191-S13 a confirmation while the Calendar is mounted drops the chip and keeps the Ride", async () => {
  globalThis.fetch = answering();
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploads(["r1"]);
  const view = await mount(store);
  expect(view.text()).toContain(WAITING);
  await setUploads([]);
  await setUploadTime("r1", 1000);
  await view.refresh(1);
  expect(count(view.text(), "Evening")).toBe(1);
  expect(view.text()).not.toContain(WAITING);
});

it("1191-S14 an answer requested at the upload time still lists the Ride", async () => {
  globalThis.fetch = answering();
  clock = 1000;
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploadTime("r1", 1000);
  const view = await mount(store);
  expect(count(view.text(), "Evening")).toBe(1);
  expect(view.text()).not.toContain(WAITING);
});

it("1191-S15 the request time survives the answer persister", async () => {
  globalThis.fetch = answering();
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  const first = await mount(store);
  await persistedAnswersTo("answers1191", first.client);
  await first.unmount();
  await setUploadTime("r1", 1000);
  const restored = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await restoreAnswers(restored, "answers1191");
  onlineManager.setOnline(false);
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  clock = 1200;
  const view = await mount(store, { client: restored });
  expect(count(view.text(), "Evening")).toBe(1);
});

const persistedAnswersTo = (db: string, client: QueryClient) =>
  answerPersister(db).persistClient(persistedAnswers(client));

it("1191-S16 an answer cached with no request time counts as requested before every upload", async () => {
  globalThis.fetch = () => new Promise<Response>(() => {});
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploadTime("r1", 1000);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(
    ["calendar", localDay(clock - 36_500 * DAY), localDay(clock + 35 * DAY)],
    { rides: [], plans: [] },
  );
  const view = await mount(store, { client });
  expect(count(view.text(), "Evening")).toBe(1);
});

it("1191-S17 the sync records the upload time under the local id of an outdoor Ride", async () => {
  const store = memoryRideFileStore();
  outdoor(store, "x");
  const world = await syncing(store, "tok");
  clock = 1000;
  await world.run();
  world.sync.trigger(true);
  await world.run();
  await world.run();
  const times = await world.dev.outbox.load(UPLOAD_TIMES);
  expect(times.map((e) => [e.id, e.failures])).toEqual([["outdoor:x", 1000]]);
});

it("1191-S18 an answer requested after the upload that lacks the Ride drops it", async () => {
  globalThis.fetch = answering();
  clock = 1100;
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  await setUploadTime("r1", 1000);
  const view = await mount(store);
  expect(count(view.text(), "Evening")).toBe(0);
});

it("1191-S19 a Ride the answer lists is listed once and its day counts the Load once", async () => {
  globalThis.fetch = answering({ rides: [accountRide("r1", "Evening")] });
  const store = memoryRideFileStore();
  recorded(store, "r1", "Evening");
  const view = await mount(store);
  expect(count(view.text(), "Evening")).toBe(1);
  const local = (await listRides(store)).find((r) => r.id === "r1");
  const day = trainingCalendar({
    rides: local ? [local] : [],
    plans: [],
    today: TODAY,
  }).weeks.flatMap((w) => w.days);
  expect(day.find((d) => d.date === TODAY)?.rides).toHaveLength(1);
});

const summary = (id: string, load: number): RideSummary => ({
  id,
  name: id,
  startedAt: at,
  durationSeconds: 1800,
  load,
  plannedLoad: null,
  outdoor: false,
  loadSource: "power",
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

it("1191-S20 a plan ridden as a different Workout is achieved with percent of planned Load", () => {
  const scored = (load: number | null) =>
    trainingCalendar({
      rides: [summary("other", 50)],
      plans: [{ ...planFor("Tempo"), load }],
      today: TODAY,
    })
      .weeks.flatMap((w) => w.days)
      .find((d) => d.date === TODAY);
  expect(scored(100)?.status).toBe("achieved");
  expect(scored(100)?.percent).toBe(50);
  expect(scored(null)?.percent).toBeNull();
  expect(scored(0)?.percent).toBeNull();
});

it("1191-S21 CalendarView shows Waiting to upload for a waiting local Ride the range lacks", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { CalendarView } = await import("./CalendarView.js");
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = renderToStaticMarkup(
    <CalendarView
      rideFiles={memoryRideFileStore()}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={false}
      today={TODAY}
      initialRides={[summary("mine", 30)]}
      accountRange={{ rides: [], plans: [] }}
      waitingIds={new Set(["mine"])}
    />,
  );
  expect(html).toContain(WAITING);
});

it("1191-S22 the neighbouring Calendar tests still pass", async () => {
  const { spawnSync } = await import("node:child_process");
  const run = spawnSync(
    "pnpm",
    [
      "exec",
      "vitest",
      "run",
      "src/calendarAccount1091.test.tsx",
      "src/calendarJustFinished1044.test.tsx",
    ],
    {
      cwd: new URL("..", import.meta.url),
      encoding: "utf8",
      timeout: 50_000,
    },
  );
  expect(run.stdout + run.stderr).toContain("passed");
  expect(run.status).toBe(0);
}, 55_000);

const requested = (urls: string[]) => {
  const url = new URL(urls[0] ?? "http://x/", "http://x");
  return { from: url.searchParams.get("from") ?? "", count: urls.length };
};

it("1363-S1 the first screen is one /api/calendar request that reaches back past the oldest Ride", async () => {
  clock = at;
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    urls.push(String(input));
    return new Response(
      JSON.stringify({
        rides: [
          { ...accountRide("old", "Eleven years"), startedAt: at - 4015 * DAY },
          { ...accountRide("mid", "Sixty days"), startedAt: at - 60 * DAY },
          accountRide("now", "This week"),
        ],
        plans: [],
      }),
    );
  };
  const view = await mount(memoryRideFileStore());
  const got = requested(urls.filter((u) => u.includes("/api/calendar")));
  expect(got.count).toBe(1);
  expect(got.from <= localDay(at - 4015 * DAY)).toBe(true);
  expect(view.text()).toContain("This week");
});

it("1363-S2 the account's whole history is requested so the Ride list holds every Ride", async () => {
  clock = at;
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    urls.push(String(input));
    return new Response(JSON.stringify({ rides: [], plans: [] }));
  };
  await mount(memoryRideFileStore());
  const got = requested(urls.filter((u) => u.includes("/api/calendar")));
  expect(got.from <= localDay(at - 4015 * DAY)).toBe(true);
});

it("1393-S4 a Ride waiting offline still shows Waiting to upload, and uploads by itself when the connection returns", async () => {
  const store = memoryRideFileStore();
  let offline = true;
  const api = recordsApi();
  const world = await syncing(store, "tok", {
    ...api,
    fetcher: async (url, init) => {
      if (offline) throw new Error("offline");
      return api.fetcher(url, init);
    },
  });
  globalThis.fetch = () => {
    throw new Error("offline");
  };
  vi.useRealTimers();
  const view = await mount(store);
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  onlineManager.setOnline(false);
  recorded(world.sync.rides, "r1", "Evening");
  await world.run();
  await view.refresh(1);
  expect(view.text()).toContain(WAITING);
  expect(api.puts).toEqual([]);
  offline = false;
  window.dispatchEvent(new Event("online"));
  await world.run();
  await world.run();
  expect(api.puts).toContain("r1");
});
