import { memoryRideFileStore, Ride } from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSimulation, RideScreen } from "./RideScreen.js";
import { fresh } from "./testDevices.js";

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
  text: "Warmup\n- 5m 50%\n- 5m 90%",
  ftp: 200,
  riderWeight: 75,
};

const startRide = () => {
  const sim = createSimulation();
  const started = Ride.start({
    ...input,
    turbo: sim.turbo,
    heartRateStrap: sim.strap,
    powerMeter: null,
    clock: sim.clock,
    file: memoryRideFileStore().file("ride"),
  });
  if (!started.ok) throw new Error(started.message);
  return { sim, ride: started.ride };
};

const props = (sim: ReturnType<typeof createSimulation>, ride: Ride) => ({
  source: { kind: "recovered" as const, ride, sim },
  ftp: 200,
  riderWeight: 75,
  rideFiles: memoryRideFileStore(),
  devices: fresh(),
  onOpenDevices: () => undefined,
  onClose: () => undefined,
});

const staticHtml = () => {
  vi.stubGlobal("document", {
    visibilityState: "visible",
    hasFocus: () => true,
  });
  const { sim, ride } = startRide();
  const html = renderToStaticMarkup(<RideScreen {...props(sim, ride)} />);
  vi.unstubAllGlobals();
  return html;
};

const mount = async () => {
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
  const { sim, ride } = startRide();
  const host = new Node_("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  await act(async () => {
    root.render(<RideScreen {...props(sim, ride)} />);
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

describe("1202 the Laps card on the Ride screen", () => {
  it("1202-S1 the Laps card sits below the chart, closed at first", () => {
    const html = staticHtml();
    const chart = html.indexOf("ride-live__chart");
    const card = html.indexOf('aria-label="Laps"');
    expect(chart).toBeGreaterThan(-1);
    expect(card).toBeGreaterThan(chart);
    expect(html).toContain("Show 2 laps");
    expect(html).not.toContain("<table");
  });

  it("1202-S4 the closed header shows the Lap count only, not the time left", () => {
    const html = staticHtml();
    const card = /<section[^>]*aria-label="Laps"[\s\S]*?<\/section>/.exec(
      html,
    )?.[0];
    expect(card ?? "").toContain("2 Laps");
    expect(card ?? "").not.toMatch(/left/);
    expect(card ?? "").not.toContain("Warmup");
  });

  it("1202-S5 the header Music button is there and no floating player shows", () => {
    const html = staticHtml();
    const header = /<header class="ride-header">[\s\S]*?<\/header>/.exec(
      html,
    )?.[0];
    expect(header ?? "").toMatch(/<button[^>]*aria-label="Music"/);
    expect(html).not.toContain("ride-dock");
  });

  it("1202-S2 opening the Laps card shows one row per Lap and marks the current Lap; closing hides them", async () => {
    const m = await mount();
    expect(m.rows()).toHaveLength(0);
    const toggle = m.button(/Show 2 laps/);
    expect(toggle.attrs["aria-expanded"]).toBe("false");
    await m.click(toggle);
    expect(m.rows()).toHaveLength(2);
    expect(m.rows()[0]?.attrs["aria-current"]).toBe("step");
    expect(m.rows()[1]?.attrs["aria-current"]).toBeUndefined();
    expect(m.rows()[0]?.childNodes[4]?.textContent).toBe("–");
    await m.click(m.button(/Hide/));
    expect(m.rows()).toHaveLength(0);
  });

  it("1202-S3 the card stays open when the Ride moves to the next Lap, and stays closed when closed", async () => {
    const closed = await mount();
    closed.sim.turbo.setPedalling(true);
    await closed.advance(1000);
    await closed.advance(5 * 60 * 1000 + 10000);
    expect(closed.ride.state.workoutSeconds).toBeGreaterThan(300);
    expect(closed.rows()).toHaveLength(0);
    const open = await mount();
    await open.click(open.button(/Show 2 laps/));
    open.sim.turbo.setPedalling(true);
    await open.advance(1000);
    await open.advance(5 * 60 * 1000 + 10000);
    expect(open.ride.state.workoutSeconds).toBeGreaterThan(300);
    expect(open.rows()).toHaveLength(2);
    expect(open.rows()[1]?.attrs["aria-current"]).toBe("step");
  });
});
