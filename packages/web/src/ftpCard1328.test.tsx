import type { FitnessDay, RideSummary } from "@turbo/core";
import {
  analyseRide,
  Library,
  listRides,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideFileStore,
} from "@turbo/core";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { FitnessView } from "./FitnessView.js";
import { setFtpGoal } from "./ftpGoal.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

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

const fitness = (files: RideFileStore) => (
  <FitnessView
    library={lib}
    waiting={waitingRidesFrom(files)}
    refreshKey={0}
    startingForm={null}
    onStartRide={() => undefined}
  />
);

describe("1328 the FTP target card offers a ridden test", () => {
  it("1328-S1 a ridden test shows the offer and does not set the FTP", async () => {
    setGoal();
    const m = await mount(fitness(await filesWith(testRide())));
    expect(m.text()).toContain("Your test suggests an FTP of 285 W.");
    expect(m.text()).toContain("Use 285 W");
    expect(m.text()).toContain("Keep my FTP");
    expect(setFtpCalls).toEqual([]);
  });

  it("1328-S2 signed out, accepting saves no FTP and the offer never returns", async () => {
    setGoal();
    const files = await filesWith(testRide());
    const m = await mount(fitness(files));
    await m.click("Use 285 W");
    expect(setFtpCalls).toEqual([]);
    expect(m.text()).not.toContain("Your test suggests");
    expect(m.text()).toContain("276 W of 290 W");
    await m.unmount();
    const again = await mount(fitness(files));
    expect(again.text()).not.toContain("Your test suggests");
  });

  it("1328-S3 keeping changes nothing and the offer never returns", async () => {
    setGoal();
    const files = await filesWith(testRide());
    const m = await mount(fitness(files));
    await m.click("Keep my FTP");
    expect(setFtpCalls).toEqual([]);
    expect(m.text()).not.toContain("Your test suggests");
    expect(m.text()).toContain("276 W of 290 W");
    await m.unmount();
    const again = await mount(fitness(files));
    expect(again.text()).not.toContain("Your test suggests");
    expect(setFtpCalls).toEqual([]);
  });

  it("1328-S4 no goal, no test-day Ride or a too short Ride offers nothing", async () => {
    const full = await filesWith(testRide());
    const none = await mount(fitness(full));
    expect(none.text()).not.toContain("Your test suggests");
    setGoal();
    const control = await mount(fitness(full));
    expect(control.text()).toContain("Your test suggests an FTP of 285 W.");
    await control.unmount();
    installDom();
    setGoal();
    const other = memoryRideFileStore();
    for (const l of rideLines(new Date(2027, 0, 9, 8).getTime(), 600, 480))
      other.file("o1").append(l);
    const noDay = await mount(fitness(other));
    expect(noDay.text()).not.toContain("Your test suggests");
    const short = await mount(fitness(await filesWith(testRide(600, 300))));
    expect(short.text()).not.toContain("Your test suggests");
    expect(setFtpCalls).toEqual([]);
  });
});

const calendarsAt = (today: string, narrow = false) =>
  renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={lib}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      today={today}
      narrow={narrow}
      initialRides={[]}
    />,
  );
const marks = (html: string) => html.split("FTP test</span>").length - 1;

describe("1328 test days show on the Calendar", () => {
  it("1328-S5 each test day shows the FTP test mark", () => {
    setGoal();
    expect(marks(calendarsAt("2027-01-11"))).toBe(1);
    expect(marks(calendarsAt("2027-01-25"))).toBeGreaterThanOrEqual(1);
  });
  it("1328-S6 no goal shows no FTP test mark", () => {
    setGoal();
    expect(marks(calendarsAt("2027-01-11"))).toBe(1);
    installDom();
    expect(marks(calendarsAt("2027-01-11"))).toBe(0);
  });
});

describe("1466 Fitness reads Rides through the account and the reader", () => {
  const spyStore = () => {
    const calls = { n: 0 };
    const boom = () => {
      calls.n++;
      throw new Error("Ride File store reached");
    };
    const store: unknown = { ids: boom, read: boom, file: boom };
    const isStore = (x: unknown): x is RideFileStore => x instanceof Object;
    if (!isStore(store)) throw new Error("no store");
    return { calls, store };
  };
  const summaryOf = async (lines: string[]) => {
    const m = memoryRideFileStore();
    for (const l of lines) m.file("test").append(l);
    const [first] = await listRides(m);
    if (!first) throw new Error("no Ride");
    return first;
  };
  const open = (
    store: RideFileStore,
    extra: Record<string, unknown>,
    signedIn = true,
  ) => (
    <FitnessView
      library={lib}
      waiting={waitingRidesFrom(store)}
      refreshKey={0}
      startingForm={null}
      onStartRide={() => undefined}
      signedIn={signedIn}
      {...extra}
    />
  );
  it("1466-S1 an account test Ride is offered from loadRide, not the reader or the store", async () => {
    setGoal();
    const lines = testRide();
    const summary = await summaryOf(lines);
    const { calls, store } = spyStore();
    const loadRide = vi.fn(async (_id: string) => ({
      kind: "found" as const,
      analysis: analyseRide(lines),
      hasPower: true,
    }));
    const linesCalls: string[] = [];
    const waiting = {
      list: async () => [summary],
      lines: async (id: string) => {
        linesCalls.push(id);
        return lines;
      },
    };
    const m = await mount(
      open(store, { accountRides: [summary], loadRide, waiting }),
    );
    expect(m.text()).toContain("Your test suggests an FTP of 285 W.");
    expect(loadRide.mock.calls.map((c) => c[0])).toEqual(["test"]);
    expect(linesCalls).not.toContain("test");
    expect(calls.n).toBe(0);
  });
  it("1466-S2 a waiting test Ride is offered from the reader, with no account call", async () => {
    setGoal();
    const lines = testRide();
    const summary = await summaryOf(lines);
    const { calls, store } = spyStore();
    const loadRide = vi.fn(async (_id: string) => ({
      kind: "missing" as const,
    }));
    const waiting = {
      list: async () => [summary],
      lines: async () => lines,
    };
    const m = await mount(open(store, { accountRides: [], loadRide, waiting }));
    expect(m.text()).toContain("Your test suggests an FTP of 285 W.");
    expect(loadRide).toHaveBeenCalledTimes(0);
    expect(calls.n).toBe(0);
  });
  it("1466-S3 signed out with no goal reads no waiting Ride lines and shows no 300 W", async () => {
    const lines = rideLines(new Date(2027, 0, 1, 8).getTime(), 0, 600).map(
      (l) => l.replace(/"power":317/g, '"power":300'),
    );
    const summary = await summaryOf(lines);
    const { calls, store } = spyStore();
    const linesCalls: string[] = [];
    const waiting = {
      list: async () => [summary],
      lines: async (id: string) => {
        linesCalls.push(id);
        return lines;
      },
    };
    const m = await mount(open(store, { waiting }, false));
    expect(linesCalls).toEqual([]);
    expect(calls.n).toBe(0);
    expect(m.text()).not.toContain("300 W");
  });
});

describe("1626 the Fitness tab fetches bests once", () => {
  it("1626-S1 new account days and Rides do not fetch the bests again", async () => {
    let rideBestsCalls = 0;
    let accountBestsCalls = 0;
    const loadRideBests = async () => {
      rideBestsCalls++;
      return [];
    };
    const loadAccountBests = async () => {
      accountBestsCalls++;
      return { bests: [], uncounted: 0 };
    };
    const waiting = {
      ...waitingRidesFrom(memoryRideFileStore()),
      list: async () => [],
      lines: async () => null,
    };
    const element = (days: FitnessDay[], rides: RideSummary[]) => (
      <FitnessView
        library={lib}
        waiting={waiting}
        refreshKey={0}
        startingForm={null}
        onStartRide={() => undefined}
        signedIn={true}
        accountDays={days}
        accountRides={rides}
        loadRideBests={loadRideBests}
        loadAccountBests={loadAccountBests}
      />
    );
    const host = new FakeNode("div");
    const hostElement: unknown = host;
    if (!isElement(hostElement)) throw new Error("host is not an element");
    const root = createRoot(hostElement);
    await act(async () => {
      root.render(element([], []));
    });
    await settle();
    await act(async () => {
      root.render(
        element(
          [
            {
              date: "2027-01-10",
              load: 50,
              fitness: 10,
              fatigue: 10,
              form: 0,
            },
          ],
          [],
        ),
      );
    });
    await settle();
    expect([rideBestsCalls, accountBestsCalls]).toEqual([1, 1]);
    await act(async () => root.unmount());
  });
});

describe("2411 the Calendar's coming weeks show the FTP test day", () => {
  it("2411-S2 coming weeks show the one test day at either width", () => {
    setGoal();
    for (const narrow of [false, true]) {
      const html = calendarsAt("2027-01-11", narrow);
      expect(
        [...html.matchAll(/data-week-start="([^"]+)"/g)].map((m) => m[1]),
      ).toEqual(["2027-02-01", "2027-01-25", "2027-01-18"]);
      expect(marks(html)).toBe(1);
      const day = html.indexOf('data-date="2027-02-07"');
      const next = html.indexOf("data-date=", day + 1);
      const at = html.indexOf("FTP test</span>");
      expect(day).toBeGreaterThan(-1);
      expect(at).toBeGreaterThan(day);
      expect(next === -1 || at < next).toBe(true);
    }
  });
});
