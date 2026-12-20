import { memoryRideFileStore, Ride } from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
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
  text: "Warmup\n- 5m 50%",
  ftp: 200,
  riderWeight: 75,
};

const file = memoryRideFileStore().file("ride");
const startRide = () => {
  const sim = createSimulation();
  const started = Ride.start({
    ...input,
    turbo: sim.turbo,
    heartRateStrap: sim.strap,
    powerMeter: null,
    clock: sim.clock,
    file,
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

const mount = async (
  onFinished?: (id: string) => void,
  extra: Record<string, unknown> = {},
) => {
  const intervals: (() => void)[] = [];
  const doc = new Doc();
  Object.assign(globalThis, {
    document: doc,
    window: globalThis,
    location: { href: "http://localhost/", origin: "http://localhost" },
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
    root.render(
      <RideScreen
        {...props(sim, ride)}
        {...(onFinished ? { onFinished } : {})}
        {...extra}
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
    "location",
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

const fakeRemote = (paired = false) => {
  let on = false;
  let secret: string | null = paired ? "s" : null;
  let waiting = false;
  let pairCalls = 0;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const l of listeners) l();
  };
  return {
    set(v: boolean) {
      on = v;
      notify();
    },
    pairCalls: () => pairCalls,
    secret: () => secret,
    connected: () => on,
    waiting: () => waiting,
    pair() {
      pairCalls += 1;
      secret = "s";
      waiting = true;
      notify();
    },
    forget() {},
    needed() {},
    start() {},
    stop() {},
    resume() {},
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    publish() {},
    send() {},
    onMessage: () => () => undefined,
  };
};

const _count = (type: string) =>
  file.lines().filter((l) => l.includes(`"${type}"`)).length;
const _lineCount = () => file.lines().length;

type M = Awaited<ReturnType<typeof mount>>;
const dialog = (m: M) => m.host.all().find((n) => n.attrs.role === "dialog");
const named = (m: M, name: string) =>
  m.host
    .all()
    .find((n) => n.nodeName === "button" && n.attrs["aria-label"] === name);

const riding = async (remote: ReturnType<typeof fakeRemote>, extra = {}) => {
  const m = await mount(undefined, { remote, ...extra });
  m.sim.turbo.setPedalling(true);
  m.sim.turbo.setPower(150);
  await m.advance(1000);
  return m;
};
const _opened = async (remote = fakeRemote()) => {
  const m = await riding(remote);
  const b = named(m, "Remote: not connected");
  expect(b).toBeDefined();
  if (!b) throw new Error("no Remote button");
  await m.click(b);
  return m;
};

describe("1553 Remote control in the Ride status bar", () => {
  const within = (n: Node_ | undefined, test: (a: Node_) => boolean) => {
    for (let a = n?.parentNode; a; a = a.parentNode) if (test(a)) return true;
    return false;
  };
  const inStatus = (a: Node_) =>
    (a.attrs.class ?? "").includes("ride-statusbar");
  const isBar = (a: Node_) => a.attrs["aria-label"] === "Ride controls";

  it("1553-S1 the Remote button sits in the status bar, not the control bar", async () => {
    const m = await riding(fakeRemote());
    const b = named(m, "Remote: not connected");
    expect(within(b, inStatus)).toBe(true);
    const bar = m.host.all().find(isBar);
    const remotes = (bar?.all() ?? []).filter(
      (n) =>
        n.nodeName === "button" &&
        (n.attrs["aria-label"]?.startsWith("Remote") ||
          n.textContent.startsWith("Remote")),
    );
    expect(bar).toBeDefined();
    expect(remotes.length).toBe(0);
  });

  it("1553-S2 the status bar Remote button reads its connection", async () => {
    const remote = fakeRemote();
    const m = await riding(remote);
    expect(named(m, "Remote: not connected")?.textContent).toBe(
      "Remote: not connected",
    );
    remote.set(true);
    await m.advance(1000);
    expect(named(m, "Remote: connected")?.textContent).toBe(
      "Remote: connected",
    );
  });

  it("1553-S3 pressing the status bar Remote button shows the dialog while riding", async () => {
    const m = await riding(fakeRemote());
    const b = named(m, "Remote: not connected");
    expect(within(b, inStatus)).toBe(true);
    if (!b) throw new Error("no Remote button");
    await m.click(b);
    expect(dialog(m)?.attrs["aria-label"]).toBe("Connect Remote");
    expect(m.ride.state.phase).toBe("riding");
  });

  const messages = (m: M) =>
    m.host.all().find((n) => (n.attrs.class ?? "").includes("ride-messages"));
  const buttons = (n: Node_ | undefined) =>
    (n?.all() ?? []).filter((x) => x.nodeName === "button");

  it("1560-S1 a paired Remote not yet connected offers Connect Remote at the top", async () => {
    const remote = fakeRemote(true);
    const m = await riding(remote);
    const bs = buttons(messages(m));
    expect(bs.length).toBe(1);
    expect(bs[0]?.textContent).toBe("Connect Remote");
    expect(bs[0]?.attrs.class ?? "").toContain("btn--compact");
  });

  it("1560-S2 pressing Connect Remote shows the dialog without pairing again", async () => {
    const remote = fakeRemote(true);
    const m = await riding(remote);
    const b = buttons(messages(m))[0];
    expect(b?.textContent).toBe("Connect Remote");
    if (!b) throw new Error("no button");
    await m.click(b);
    expect(dialog(m)?.attrs["aria-label"]).toBe("Connect Remote");
    expect(remote.pairCalls()).toBe(0);
    expect(m.ride.state.phase).toBe("riding");
  });

  it("1560-S3 once the Remote connects the button and dialog go", async () => {
    const remote = fakeRemote(true);
    const m = await riding(remote);
    const b = buttons(messages(m))[0];
    expect(b?.textContent).toBe("Connect Remote");
    if (!b) throw new Error("no button");
    await m.click(b);
    remote.set(true);
    await m.advance(1000);
    expect(messages(m)?.textContent).toContain("Remote connected");
    expect(
      buttons(messages(m)).some((x) => x.textContent === "Connect Remote"),
    ).toBe(false);
    expect(dialog(m)).toBeUndefined();
  });
});
