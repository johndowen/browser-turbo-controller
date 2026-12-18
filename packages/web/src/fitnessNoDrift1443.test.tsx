import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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

const who = vi.hoisted((): { user: object | null } => ({ user: {} }));
vi.mock("./auth.js", async (orig) => ({
  ...(await orig<object>()),
  accountEnabled: () => true,
  loadAuth: async () => ({ user: () => who.user, token: async () => "tok" }),
}));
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
beforeEach(async () => {
  installDom();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 11, 9));
  lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(276);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const days = Array.from({ length: 8 }, (_, i) => ({
  date: `2027-01-${String(4 + i).padStart(2, "0")}`,
  load: 10,
  fitness: 31.5 + i,
  fatigue: 40 + i,
  form: -8.5,
}));
const effort = (band: string) => ({ band, seconds: 600 });
const render = async (files: RideFileStore) =>
  mount(
    <QueryClientProvider client={new QueryClient()}>
      <AccountFitness
        library={lib}
        waiting={waitingRidesFrom(files)}
        refreshKey={0}
        startingForm={null}
        onStartRide={() => undefined}
      />
    </QueryClientProvider>,
  );

describe("1443 the Fitness screen no longer shows the hold-before-drift card", () => {
  it("1443-S1 signed in with stored Z4, Z5 and Z6 efforts, there is no Hold before heart rate drifts section", async () => {
    who.user = {};
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/api/fitness"))
        return new Response(JSON.stringify({ days }));
      if (url.includes("drift=1"))
        return new Response(
          JSON.stringify({
            rides: [
              {
                startedAt: new Date(2027, 0, 8, 8).getTime(),
                efforts: ["Z4", "Z5", "Z6"].map(effort),
              },
            ],
          }),
        );
      return new Response("{}", { status: 404 });
    });
    const m = await render(memoryRideFileStore());
    expect(m.text()).toContain("38.5");
    expect(m.text()).not.toContain("Hold before heart rate drifts");
    expect(m.text()).not.toContain("not enough data yet");
  });

  it("1443-S2 signed out with local Rides, there is no Hold before heart rate drifts section", async () => {
    who.user = null;
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
    const m = await render(await filesWith(testRide()));
    expect(m.text()).toContain("Fitness");
    expect(m.text()).not.toContain("Hold before heart rate drifts");
    expect(m.text()).not.toContain("not enough data yet");
  });
});
