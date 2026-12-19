import { liveStats, memoryRideFileStore, Ride } from "@turbo/core";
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

const fakeRemote = (unpaired = false) => {
  let on = false;
  let secret: string | null = unpaired ? null : "s";
  let waiting = false;
  let pairs = 0;
  const listeners = new Set<() => void>();
  return {
    set(v: boolean) {
      on = v;
      for (const l of listeners) l();
    },
    secret: () => secret,
    connected: () => on,
    waiting: () => waiting,
    pairs: () => pairs,
    pair() {
      pairs++;
      secret = "s";
      waiting = true;
      for (const l of listeners) l();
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

const count = (type: string) =>
  file.lines().filter((l) => l.includes(`"${type}"`)).length;

const lostStrap = async () => {
  const m = await mount();
  m.sim.turbo.setPedalling(true);
  m.sim.turbo.setPower(150);
  await m.advance(1000);
  m.sim.strap.drop();
  await m.advance(1000);
  return m;
};

const dialog = (m: Awaited<ReturnType<typeof mount>>) =>
  m.host.all().find((n) => n.attrs.role === "dialog");

describe("1351 manual reconnect", () => {
  it("1351-S1 Reconnect opens the Devices dialog over the Ride; the strap rejoins once; Close returns to the Ride still riding", async () => {
    const m = await lostStrap();
    expect(m.host.textContent).toContain("heart-rate strap disconnected");
    expect(m.ride.state.phase).toBe("riding");
    expect(dialog(m)).toBeUndefined();
    await m.click(m.button(/^Reconnect$/));
    const d = dialog(m);
    expect(d?.textContent).toContain("Devices");
    expect(m.host.all().some((n) => n.attrs["aria-label"] === "Laps")).toBe(
      true,
    );
    m.sim.strap.reconnect();
    await m.advance(1000);
    expect(count("heart-rate-drop")).toBe(1);
    expect(count("heart-rate-return")).toBe(1);
    await m.click(m.button(/^Close$/));
    expect(dialog(m)).toBeUndefined();
    expect(m.host.textContent).not.toContain("heart-rate strap disconnected");
    expect(m.ride.state.phase).toBe("riding");
    expect(count("pause")).toBe(0);
    expect(count("heart-rate-return")).toBe(1);
  });

  it("1351-S2 Remote disconnected keeps its notice with a Reconnect button that opens the dialog", async () => {
    const remote = fakeRemote();
    const m = await mount(undefined, { remote });
    m.sim.turbo.setPedalling(true);
    m.sim.turbo.setPower(150);
    remote.set(true);
    await m.advance(1000);
    expect(m.host.textContent).toContain("Remote connected");
    remote.set(false);
    await m.advance(1000);
    expect(m.host.textContent).toContain("Remote disconnected");
    await m.click(m.button(/^Reconnect$/));
    expect(dialog(m)).toBeDefined();
    expect(m.ride.state.phase).toBe("riding");
    remote.set(true);
    await m.advance(1000);
    expect(m.host.textContent).toContain("Remote connected");
    await m.click(m.button(/^Close$/));
    expect(dialog(m)).toBeUndefined();
    expect(m.ride.state.phase).toBe("riding");
  });

  for (const phase of ["riding", "paused", "cooldown"] as const) {
    for (const lost of ["strap", "remote"] as const) {
      it(`1351-S3 phase ${phase} stays the same around the dialog with the ${lost} lost`, async () => {
        const remote = fakeRemote();
        const m = await mount(undefined, { remote });
        m.sim.turbo.setPedalling(true);
        m.sim.turbo.setPower(150);
        remote.set(true);
        await m.advance(1000);
        if (phase === "paused") m.ride.pause();
        if (phase === "cooldown") await m.advance(301000);
        const before = m.ride.state.phase;
        if (lost === "strap") m.sim.strap.drop();
        else remote.set(false);
        await m.advance(1000);
        const pauses = count("pause");
        const resumes = count("resume");
        await m.click(m.button(/^Reconnect$/));
        expect(dialog(m)).toBeDefined();
        await m.click(m.button(/^Close$/));
        expect(dialog(m)).toBeUndefined();
        expect(m.ride.state.phase).toBe(before);
        expect(count("resume")).toBe(resumes);
        expect(count("pause")).toBe(pauses);
      });
    }
  }

  it("1351-S4 Reconnect shows only for a lost strap; a Turbo drop keeps its own message", async () => {
    const m = await mount();
    await m.advance(1000);
    const reconnects = () =>
      m.host
        .all()
        .filter(
          (n) => n.nodeName === "button" && /^Reconnect$/.test(n.textContent),
        ).length;
    expect(reconnects()).toBe(0);
    m.sim.turbo.drop();
    await m.advance(1000);
    expect(m.host.textContent).toContain(
      "The Turbo disconnected. Reconnect it, then press Resume.",
    );
    expect(reconnects()).toBe(0);
    m.sim.strap.drop();
    await m.advance(1000);
    expect(reconnects()).toBe(1);
    expect(m.host.textContent).toContain("The Turbo disconnected.");
  });
});

const remoteBtn = (m: Awaited<ReturnType<typeof mount>>) =>
  m.host
    .all()
    .find(
      (n) =>
        n.nodeName === "button" &&
        /^Remote: /.test(n.attrs["aria-label"] ?? ""),
    );
const riding = async (unpaired: boolean) => {
  const remote = fakeRemote(unpaired);
  const m = await mount(undefined, { remote });
  m.sim.turbo.setPedalling(true);
  m.sim.turbo.setPower(150);
  await m.advance(1000);
  return { remote, m };
};
const opened = async (unpaired = true) => {
  const r = await riding(unpaired);
  const b = remoteBtn(r.m);
  expect(b).toBeDefined();
  if (b) await r.m.click(b);
  return r;
};
const connectDialog = (m: Awaited<ReturnType<typeof mount>>) =>
  m.host
    .all()
    .find(
      (n) =>
        n.attrs.role === "dialog" && n.attrs["aria-label"] === "Connect Remote",
    );

describe("1512 connect Remote during a Ride", () => {
  it("1512-S1 control bar Remote button shows the connection", async () => {
    const { remote, m } = await riding(true);
    expect(remoteBtn(m)?.attrs["aria-label"]).toBe("Remote: not connected");
    remote.set(true);
    await m.advance(1000);
    expect(remoteBtn(m)?.attrs["aria-label"]).toBe("Remote: connected");
  });

  it("1512-S2 pressing it opens the Connect Remote dialog with the QR", async () => {
    const { m } = await opened();
    expect(connectDialog(m)).toBeDefined();
    expect(
      m.host
        .all()
        .some(
          (n) => n.attrs["aria-label"] === "Pairing QR that opens the Remote",
        ),
    ).toBe(true);
    expect(m.host.textContent).toContain(
      "Waiting for your phone to scan the QR",
    );
    expect(m.card()).toBeDefined();
    expect(m.ride.state.phase).toBe("riding");
  });

  it("1512-S3 the Ride keeps recording while the dialog is open", async () => {
    const { m } = await opened();
    const before = liveStats(m.ride.state).elapsedSeconds;
    const samples = count("sample");
    const pauses = count("pause");
    await m.advance(1000);
    await m.advance(1000);
    await m.advance(1000);
    expect(liveStats(m.ride.state).elapsedSeconds).toBe(before + 3);
    expect(count("sample")).toBeGreaterThan(samples);
    expect(count("pause")).toBe(pauses);
  });

  it("1512-S4 the dialog closes by itself once the Remote connects", async () => {
    const { remote, m } = await opened();
    remote.set(true);
    await m.advance(1000);
    expect(connectDialog(m)).toBeUndefined();
    expect(m.host.textContent).toContain("Remote connected");
    expect(m.ride.state.phase).toBe("riding");
  });

  it("1512-S5 Close returns to the Ride still riding", async () => {
    const { m } = await opened();
    const pauses = count("pause");
    const closes = m.host
      .all()
      .filter((n) => n.nodeName === "button" && n.textContent === "Close");
    expect(closes.length).toBe(1);
    expect(closes[0]?.attrs.class ?? "").not.toContain("compact");
    if (closes[0]) await m.click(closes[0]);
    expect(connectDialog(m)).toBeUndefined();
    expect(m.ride.state.phase).toBe("riding");
    expect(count("pause")).toBe(pauses);
  });

  it("1512-S6 Pair a Remote opens the dialog, not Devices", async () => {
    let devices = 0;
    const remote = fakeRemote(true);
    const m = await mount(undefined, {
      remote,
      onOpenDevices: () => devices++,
    });
    m.sim.turbo.setPedalling(true);
    m.sim.turbo.setPower(150);
    await m.advance(1000);
    await m.click(m.button(/^Pair a Remote$/));
    expect(connectDialog(m)).toBeDefined();
    expect(devices).toBe(0);
  });

  it("1512-S7 a dropped paired Remote shows its existing QR without pairing again", async () => {
    const { remote, m } = await opened(false);
    expect(connectDialog(m)).toBeDefined();
    expect(
      m.host
        .all()
        .some(
          (n) => n.attrs["aria-label"] === "Pairing QR that opens the Remote",
        ),
    ).toBe(true);
    expect(remote.pairs()).toBe(0);
  });
});
