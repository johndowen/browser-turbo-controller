import {
  type BluetoothPort,
  type Devices,
  devices as makeDevices,
  memoryRideFileStore,
  type Reading,
  Ride,
  type Turbo,
} from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { createSimulation, RideScreen } from "./RideScreen.js";

class Node_ {
  childNodes: Node_[] = [];
  parentNode: Node_ | null = null;
  attrs: Record<string, string> = {};
  styles = { setProperty() {}, removeProperty() {} };
  get style() {
    return this.styles;
  }
  handlers = new Map<string, ((e: unknown) => void)[]>();
  nodeType: number;
  constructor(
    public nodeName: string,
    public data = "",
  ) {
    this.nodeType = nodeName === "#text" ? 3 : nodeName === "#comment" ? 8 : 1;
  }
  get ownerDocument(): unknown {
    return Reflect.get(globalThis, "document");
  }
  get tagName() {
    return this.nodeName.toUpperCase();
  }
  get firstChild(): Node_ | null {
    return this.childNodes[0] ?? null;
  }
  get nextSibling(): Node_ | null {
    const p = this.parentNode;
    return p ? (p.childNodes[p.childNodes.indexOf(this) + 1] ?? null) : null;
  }
  get textContent(): string {
    return this.nodeType === 1
      ? this.childNodes.map((c) => c.textContent).join("")
      : this.data;
  }
  set textContent(v: string) {
    this.childNodes = v ? [new Node_("#text", v)] : [];
    for (const c of this.childNodes) c.parentNode = this;
  }
  set nodeValue(v: string) {
    this.data = v;
  }
  get nodeValue() {
    return this.data;
  }
  appendChild(c: Node_) {
    return this.insertBefore(c, null);
  }
  insertBefore(c: Node_, ref: Node_ | null) {
    c.parentNode?.removeChild(c);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(c);
    else this.childNodes.splice(i, 0, c);
    c.parentNode = this;
    return c;
  }
  removeChild(c: Node_) {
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
  getBoundingClientRect() {
    return { width: 0, height: 0 };
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }
  removeEventListener(type: string, fn: (e: unknown) => void) {
    this.handlers.set(
      type,
      (this.handlers.get(type) ?? []).filter((x) => x !== fn),
    );
  }
  contains(n: Node_ | null): boolean {
    return n === this || this.childNodes.some((c) => c.contains(n));
  }
  all(): Node_[] {
    return [this, ...this.childNodes.flatMap((c) => c.all())];
  }
}

class Doc extends Node_ {
  activeElement = null;
  defaultView: unknown = globalThis;
  visibilityState = "visible";
  body = new Node_("body");
  documentElement = new Node_("html");
  constructor() {
    super("#document");
  }
  hasFocus() {
    return true;
  }
  createElement(n: string) {
    return new Node_(n);
  }
  createElementNS(_: string, n: string) {
    return new Node_(n);
  }
  createTextNode(t: string) {
    return new Node_("#text", t);
  }
  createComment(t: string) {
    return new Node_("#comment", t);
  }
}

const isElement = (v: unknown): v is Element => v instanceof Node_;

const input = {
  name: "Test",
  text: "Warmup\n- 5m 50%",
  ftp: 200,
  riderWeight: 75,
};

class Fake implements Turbo {
  name = "fake";
  connected = true;
  retrying = false;
  retryNowCalls = 0;
  private conn = new Set<(c: boolean) => void>();
  private ret = new Set<(r: boolean) => void>();
  constructor(private readonly pedals: boolean) {}
  reading(): Reading {
    if (!this.connected) return { power: null, cadence: null, heartRate: null };
    return this.pedals
      ? { power: 150, cadence: 90, heartRate: null }
      : { power: null, cadence: null, heartRate: 130 };
  }
  onConnectionChange(l: (c: boolean) => void) {
    this.conn.add(l);
    return () => this.conn.delete(l);
  }
  onRetryingChange(l: (r: boolean) => void) {
    this.ret.add(l);
    return () => this.ret.delete(l);
  }
  retryNow() {
    this.retryNowCalls++;
  }
  setTargetPower() {}
  close() {}
  set(c: boolean) {
    this.connected = c;
    for (const l of [...this.conn]) l(c);
  }
  retry(r: boolean) {
    this.retrying = r;
    for (const l of [...this.ret]) l(r);
  }
}

const world = (kind: "turbo" | "strap") => {
  const calls: string[] = [];
  let tick = () => {};
  const bluetooth: BluetoothPort = {
    permitted: async () => [{ id: "dev", name: "dev" }],
    connectSensor: async (_k: string, id: string) => {
      calls.push(id);
      return new Fake(false);
    },
    connectTurbo: async (id: string) => {
      calls.push(id);
      return new Fake(true);
    },
    close: async () => {},
    pair: async () => ({ ok: false as const, message: "no" }),
  };
  const d: Devices = makeDevices({
    memory: {
      list: (k) =>
        k === kind ? [{ id: "dev", name: "dev", lastUsed: 1 }] : [],
      remember() {},
      forget() {},
      clear() {},
    },
    bluetooth,
    timer: {
      now: () => 0,
      every: (_ms, fn) => {
        tick = fn;
        return () => {};
      },
    },
  });
  const turbo = new Fake(true);
  const strap = new Fake(false);
  d.pairTurbo(turbo);
  d.pairSensor("strap", strap);
  d.start();
  const startRide = () => {
    const sim = createSimulation();
    const started = Ride.start({
      ...input,
      turbo: d.device("turbo"),
      heartRateStrap: d.device("strap"),
      powerMeter: null,
      clock: sim.clock,
      file: memoryRideFileStore().file("ride"),
    });
    if (!started.ok) throw new Error(started.message);
    return { sim, ride: started.ride };
  };
  return { d, calls, tick: () => tick(), turbo, strap, startRide };
};

const mount = async (w: ReturnType<typeof world>) => {
  const intervals: (() => void)[] = [];
  const doc = new Doc();
  Object.assign(globalThis, {
    document: doc,
    window: globalThis,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setInterval: (fn: () => void) => intervals.push(fn),
    clearInterval() {},
    localStorage: {
      getItem: () => null,
      setItem() {},
      removeItem() {},
    },
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    scrollTo() {},
    history: { pushState() {}, back() {}, go() {} },
    HTMLIFrameElement: class {},
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { sim, ride } = w.startRide();
  const host = new Node_("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <RideScreen
        source={{ kind: "recovered" as const, ride, sim }}
        ftp={200}
        riderWeight={75}
        rideFiles={memoryRideFileStore()}
        devices={w.d}
        onOpenDevices={() => undefined}
        onClose={() => undefined}
      />,
    );
  });
  const button = (text: RegExp) => {
    const b = host
      .all()
      .find((n) => n.nodeName === "button" && text.test(n.textContent));
    if (!b) throw new Error(`no button ${text}`);
    return b;
  };
  const click = async (n: Node_) => {
    await act(async () => {
      for (const fn of host.handlers.get("click") ?? [])
        fn({
          type: "click",
          target: n,
          currentTarget: host,
          bubbles: true,
          stopPropagation() {},
          preventDefault() {},
        });
    });
  };
  const rows = () =>
    host
      .all()
      .filter(
        (n) =>
          n.nodeName === "tr" &&
          n.parentNode?.nodeName === "tbody" &&
          n.attrs["aria-label"] !== "x",
      );
  const card = () =>
    host
      .all()
      .find(
        (n) => n.attrs["aria-label"] === "Laps" && n.nodeName === "section",
      );
  const advance = async (ms: number) => {
    sim.skip(ms);
    await act(async () => {
      for (const fn of intervals) fn();
    });
  };
  return { host, button, click, rows, card, advance, ride, root, sim };
};

afterEach(() => {
  for (const k of [
    "document",
    "window",
    "addEventListener",
    "removeEventListener",
    "dispatchEvent",
    "setInterval",
    "clearInterval",
    "localStorage",
    "matchMedia",
    "scrollTo",
    "history",
    "HTMLIFrameElement",
    "IS_REACT_ACT_ENVIRONMENT",
  ])
    Reflect.deleteProperty(globalThis, k);
});

const noPair = (m: { host: Node_ }) =>
  expect(m.host.textContent).not.toMatch(/Pair Turbo|Pair heart-rate strap/);

describe("1334-S4 Reconnect now on the Ride screen", () => {
  it.each(["turbo", "strap"] as const)(
    "1334-S4 a dropped %s shows Reconnecting…, then lost, and the button works in both",
    async (kind) => {
      const w = world(kind);
      const m = await mount(w);
      const dev = kind === "turbo" ? w.turbo : w.strap;
      await act(async () => {
        dev.set(false);
        dev.retry(true);
      });
      expect(m.host.textContent).toContain("Reconnecting…");
      noPair(m);
      await m.click(m.button(/^Reconnect now$/));
      expect(dev.retryNowCalls).toBe(1);
      expect(w.calls).toEqual([]);
      await act(async () => dev.retry(false));
      expect(m.host.textContent).not.toContain("Reconnecting…");
      expect(m.host.textContent).toContain("lost");
      await m.click(m.button(/^Reconnect now$/));
      await act(async () => {
        for (let i = 0; i < 20; i++) await Promise.resolve();
      });
      expect(w.calls).toEqual(["dev"]);
      noPair(m);
      expect(m.host.textContent).not.toContain("Reconnect now");
      expect(m.host.textContent).not.toContain("Reconnecting…");
    },
  );
});

afterEach(() => {
  for (const k of [
    "document",
    "window",
    "addEventListener",
    "removeEventListener",
    "dispatchEvent",
    "setInterval",
    "clearInterval",
    "localStorage",
    "matchMedia",
    "scrollTo",
    "history",
    "HTMLIFrameElement",
    "IS_REACT_ACT_ENVIRONMENT",
  ])
    Reflect.deleteProperty(globalThis, k);
});
