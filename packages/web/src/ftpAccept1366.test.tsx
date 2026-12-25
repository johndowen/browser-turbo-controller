import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideFileStore,
} from "@turbo/core";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountFitness } from "./AccountFitness.js";
import { PLANS_KEY } from "./accountPlans.js";
import { libraryWithAccount, SETTINGS_KEY } from "./accountSettings.js";
import { setFtpGoal } from "./ftpGoal.js";
import { waitingRidesFrom } from "./waitingRides.js";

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

vi.mock("./auth.js", async (orig) => ({
  ...(await orig<object>()),
  accountEnabled: () => true,
  loadAuth: async () => ({ user: () => ({}), token: async () => "tok" }),
}));

const wk = (start: string) => ({
  start,
  load: 500,
  zones: [60, 60, 60, 60, 60, 60, 60],
  bands: { z1z2: 120, z3: 60, z4plus: 180 },
  noPower: 0,
  notAvailable: 0,
});
const baseline = {
  hasFtp: true,
  weeks: [500, 500, 500, 500, 100].map((_, i) => wk(`w${i}`)),
  total: wk("total"),
};
const setGoal = () =>
  setFtpGoal({
    ftp: 276,
    targetFtp: 290,
    weeks: 8,
    baseline,
    fitness: 50,
    today: "2026-12-13",
  });

const rideLines = (start: number, warm: number, effort: number) => [
  JSON.stringify({
    type: "ride-start",
    ts: start,
    name: "Test",
    text: "",
    ftp: 276,
    steps: [],
    heartRateStrap: false,
  }),
  JSON.stringify({ type: "pedal", ts: start + 1 }),
  ...Array.from({ length: warm + effort }, (_, i) =>
    JSON.stringify({
      type: "sample",
      ts: start + 1000 * (i + 1),
      power: i < warm ? 150 : 317,
      heartRate: null,
      cadence: null,
      target: 0,
      adjustment: 0,
    }),
  ),
  JSON.stringify({ type: "finish", ts: start + 1000 * (warm + effort + 2) }),
];

const filesWith = async (lines: string[] | null): Promise<RideFileStore> => {
  const files = memoryRideFileStore();
  if (lines) for (const l of lines) files.file("t1").append(l);
  return files;
};
const testRide = (warm = 600, effort = 480) =>
  rideLines(new Date(2027, 0, 10, 8).getTime(), warm, effort);

const settle = async () => {
  for (let i = 0; i < 60; i++)
    await act(async () => {
      await Promise.resolve();
    });
};
const isElement = (n: unknown): n is Element => n instanceof FakeNode;
const mount = async (element: ReactElement) => {
  const host = new FakeNode("div");
  const hostElement: unknown = host;
  if (!isElement(hostElement)) throw new Error("host is not an element");
  const root = createRoot(hostElement);
  await act(async () => {
    root.render(element);
  });
  await settle();
  const button = (label: string) =>
    host.find((n) => n.nodeName === "button" && n.textContent === label);
  return {
    text: () => host.textContent,
    click: async (label: string) => {
      const n = button(label);
      const key =
        n && Object.keys(n).find((k) => k.startsWith("__reactProps$"));
      const props: unknown = key && n ? Reflect.get(n, key) : {};
      const fn = props instanceof Object ? Reflect.get(props, "onClick") : null;
      if (typeof fn !== "function") throw new Error(`no ${label} button`);
      await act(async () => {
        fn();
      });
      await settle();
    },
    unmount: () => act(async () => root.unmount()),
  };
};

let lib: Library;
let setFtpCalls: number[];
beforeEach(async () => {
  installDom();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 11, 9));
  lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(276);
  setFtpCalls = [];
  const real = lib.setFtp.bind(lib);
  lib.setFtp = async (ftp: number) => {
    setFtpCalls.push(ftp);
    return real(ftp);
  };
});
afterEach(() => {
  vi.useRealTimers();
});

describe("1366 accepting an FTP test changes the signed-in Rider's FTP", () => {
  let client: QueryClient;
  let puts: { key: string; value: unknown }[];
  let putStatus: number;
  const stubFetch = () => {
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT" && url.includes("/api/records-settings")) {
        puts.push(JSON.parse(String(init.body)));
        return new Response("{}", { status: putStatus });
      }
      return new Response("{}", { status: 404 });
    });
  };
  const signedIn = async (files: RideFileStore) => {
    client = new QueryClient();
    client.setQueryData(SETTINGS_KEY, { ftp: 250 });
    puts = [];
    putStatus = 200;
    stubFetch();
    setGoal();
    return mount(
      <QueryClientProvider client={client}>
        <AccountFitness
          library={lib}
          waiting={waitingRidesFrom(files)}
          refreshKey={0}
          startingForm={null}
          onStartRide={() => undefined}
        />
      </QueryClientProvider>,
    );
  };
  afterEach(() => {
    onlineManager.setOnline(true);
    vi.unstubAllGlobals();
  });

  it("1366-S1 accepting saves the FTP to the account and every screen shows it", async () => {
    const files = await filesWith(testRide());
    const m = await signedIn(files);
    expect(m.text()).toContain("250 W of 290 W");
    await m.click("Use 285 W");
    expect(puts.map((p) => [p.key, p.value])).toEqual([["ftp", 285]]);
    expect(m.text()).toContain("285 W of 290 W");
    expect(m.text()).not.toContain("250 W of 290 W");
    expect(m.text()).not.toContain("Your test suggests");
    expect(client.getQueryData(SETTINGS_KEY)).toMatchObject({ ftp: 285 });
  });

  it("1366-S2 a save that cannot reach the account keeps the offer and tells the Rider", async () => {
    const files = await filesWith(testRide());
    const m = await signedIn(files);
    onlineManager.setOnline(false);
    await m.click("Use 285 W");
    expect(m.text()).toContain("Your test suggests an FTP of 285 W.");
    expect(m.text()).toContain("Use 285 W");
    expect(m.text()).toContain("Needs a connection to save");
    expect(m.text()).toContain("250 W of 290 W");
    onlineManager.setOnline(true);
    putStatus = 500;
    await m.click("Use 285 W");
    expect(m.text()).toContain("The FTP was not saved.");
    expect(m.text()).toContain("Use 285 W");
    expect(m.text()).toContain("250 W of 290 W");
    await m.unmount();
    const again = await mount(
      <QueryClientProvider client={client}>
        <AccountFitness
          library={lib}
          waiting={waitingRidesFrom(files)}
          refreshKey={0}
          startingForm={null}
          onStartRide={() => undefined}
        />
      </QueryClientProvider>,
    );
    expect(again.text()).toContain("Your test suggests an FTP of 285 W.");
  });
});

describe("1966 the Fitness forecast uses only the account's Planned Workouts", () => {
  const LOADING = "Loading your Planned Workouts…";
  const OFFLINE = "Your Planned Workouts show once you are online.";
  let client: QueryClient;
  const fitnessWith = async () => {
    const account = libraryWithAccount(
      await Library.open(memoryLibraryStore(), () => "x"),
      { ftp: 276 },
    );
    return (
      <QueryClientProvider client={client}>
        <AccountFitness
          library={account}
          waiting={waitingRidesFrom(memoryRideFileStore())}
          refreshKey={0}
          startingForm={null}
          onStartRide={() => undefined}
        />
      </QueryClientProvider>
    );
  };
  afterEach(() => {
    onlineManager.setOnline(true);
    vi.unstubAllGlobals();
  });

  it("1966-S1 says the Planned Workouts are loading while the account has not answered", async () => {
    client = new QueryClient();
    vi.stubGlobal("fetch", (url: string) =>
      url.includes("/api/records-plans")
        ? new Promise<Response>(() => undefined)
        : Promise.resolve(new Response("{}", { status: 404 })),
    );
    const m = await mount(await fitnessWith());
    expect(m.text()).toContain(LOADING);
    await m.unmount();
  });

  it("1966-S2 offline says plans show once online, and a kept answer replaces it", async () => {
    client = new QueryClient();
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("{}", { status: 404 })),
    );
    onlineManager.setOnline(false);
    const element = await fitnessWith();
    const m = await mount(element);
    expect(m.text()).toContain(OFFLINE);
    client.setQueryData(PLANS_KEY, [
      {
        date: "2026-12-22",
        name: "Account Ramp",
        text: "-60m 100%",
        load: null,
      },
    ]);
    await mount(element);
    const again = await mount(element);
    expect(again.text()).not.toContain(OFFLINE);
    expect(again.text()).not.toContain(LOADING);
    await m.unmount();
    await again.unmount();
  });
});
