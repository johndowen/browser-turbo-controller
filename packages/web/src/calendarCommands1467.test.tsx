// biome-ignore-all lint/suspicious/noFocusedTests: `fit` is the FIT file test helper
import {
  Library,
  listRides,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideFileStore,
} from "@turbo/core";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { registerSyncRun, type SyncOutcome } from "./syncStatus.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

vi.mock("uplot", () => ({
  default: class {
    destroy() {}
    setSize() {}
  },
}));

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const BASE = Math.round(
  (new Date(2026, 10, 1, 8).getTime() - FIT_EPOCH_MS) / 1000,
);

function crc16(bytes: number[]): number {
  const table = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
    0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  let crc = 0;
  for (const byte of bytes) {
    let tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[byte & 0xf] ?? 0);
    tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[(byte >> 4) & 0xf] ?? 0);
  }
  return crc;
}
const le = (v: number, n: number) =>
  Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff);

function fit(
  serial: number,
  seconds: number,
  power = 200,
  offset = 0,
): Uint8Array {
  const START = BASE + offset;
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial, 4), ...le(START, 4));
  body.push(
    0x41,
    0,
    0,
    20,
    0,
    4,
    253,
    4,
    0x86,
    3,
    1,
    2,
    5,
    4,
    0x86,
    7,
    2,
    0x84,
  );
  for (let t = 0; t < seconds; t++)
    body.push(
      1,
      ...le(START + t, 4),
      130,
      ...le(t * 5 * 100, 4),
      ...le(power, 2),
    );
  const header = [
    14,
    0x20,
    ...le(2132, 2),
    ...le(body.length, 4),
    0x2e,
    0x46,
    0x49,
    0x54,
  ];
  header.push(...le(crc16(header), 2));
  const all = [...header, ...body];
  return Uint8Array.from([...all, ...le(crc16(all), 2)]);
}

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
    confirm: () => true,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  });
};

const settle = async () => {
  for (let i = 0; i < 60; i++)
    await act(async () => {
      await Promise.resolve();
    });
};
const isElement = (n: unknown): n is Element => n instanceof FakeNode;
const propsOf = (n: FakeNode): Record<string, unknown> => {
  const key = Object.keys(n).find((k) => k.startsWith("__reactProps$"));
  const props: unknown = key ? Reflect.get(n, key) : {};
  return props instanceof Object
    ? Object.fromEntries(Object.entries(props))
    : {};
};
const mount = async (element: ReactElement) => {
  const host = new FakeNode("div");
  const hostElement: unknown = host;
  if (!isElement(hostElement)) throw new Error("host is not an element");
  const root = createRoot(hostElement);
  await act(async () => {
    root.render(element);
  });
  await settle();
  const call = async (n: FakeNode | null, name: string, ...args: unknown[]) => {
    const fn = n ? propsOf(n)[name] : null;
    if (typeof fn !== "function") throw new Error(`no ${name} handler`);
    await act(async () => {
      fn(...args);
    });
    await settle();
  };
  const button = (label: string) =>
    [host, document.body]
      .filter((r): r is FakeNode => r instanceof FakeNode)
      .map((root) =>
        root.find(
          (n) =>
            n.nodeName === "button" &&
            (n.textContent === label || n.getAttribute("aria-label") === label),
        ),
      )
      .find((n) => n) ?? null;
  return {
    text: () => host.textContent,
    attr: (label: string, name: string) =>
      button(label)?.getAttribute(name) ?? null,
    press: (label: string) => {
      const node = button(label);
      if (!node) throw new Error("no button");
      const fn = propsOf(node).onClick;
      if (typeof fn !== "function") throw new Error("no onClick");
      return act(async () => {
        fn();
      });
    },
    click: (label: string) => call(button(label), "onClick"),
    clickWith: (label: string, event: unknown) =>
      call(button(label), "onClick", event),
    clickCard: (name: string) =>
      call(
        host.find(
          (n) =>
            n.textContent.includes(name) &&
            typeof propsOf(n).onClick === "function",
        ),
        "onClick",
      ),
    type: (value: string) =>
      call(
        host.find(
          (n) =>
            n.nodeName === "input" &&
            "type" in propsOf(n) &&
            propsOf(n).type === "number",
        ),
        "onChange",
        {
          target: { value },
        },
      ),
    dateValue: () => {
      const n = host.find(
        (x) => x.nodeName === "input" && propsOf(x).type === "date",
      );
      return n ? propsOf(n).value : null;
    },
    setDate: (value: string) =>
      call(
        host.find((n) => n.nodeName === "input" && propsOf(n).type === "date"),
        "onChange",
        { target: { value } },
      ),
    submit: () =>
      call(
        host.find((n) => n.nodeName === "form"),
        "onSubmit",
        {
          preventDefault() {},
        },
      ),
    pickFile: (name: string) =>
      call(
        host.find((n) => n.nodeName === "input" && propsOf(n).type === "file"),
        "onChange",
        {
          target: {
            files: [{ name, arrayBuffer: async () => new ArrayBuffer(4) }],
          },
        },
      ),
  };
};

const TODAY = "2026-11-01";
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
const waitingRide = [
  JSON.stringify({
    type: "ride-start",
    ts: new Date(2026, 10, 1, 8).getTime(),
    name: "Waiting ride",
    text: "",
    ftp: 276,
    steps: [],
    heartRateStrap: false,
  }),
  JSON.stringify({ type: "pedal", ts: new Date(2026, 10, 1, 8).getTime() + 1 }),
  JSON.stringify({
    type: "finish",
    ts: new Date(2026, 10, 1, 8).getTime() + 600000,
  }),
];
const outdoorStore = async () => {
  const store = memoryRideFileStore();
  await rideCommandsFrom(store).importFit(
    [{ name: "o.fit", bytes: fit(1, 3600) }],
    {},
  );
  return store;
};
const setup = async (
  rideStore: RideFileStore,
  waitingIds?: ReadonlySet<string>,
) => {
  installDom();
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(250);
  const { calls } = spyStore();
  const real = rideCommandsFrom(rideStore);
  const log: Record<string, unknown[][]> = {
    importFit: [],
    enterLoad: [],
    deleteOutdoorRide: [],
    deleteRide: [],
  };
  const commands = {
    syncIntervals: real.syncIntervals,
    importFit: async (...a: Parameters<typeof real.importFit>) => {
      log.importFit?.push(a);
      return [{ name: "a.fit", status: "imported" as const }];
    },
    enterLoad: async (...a: Parameters<typeof real.enterLoad>) => {
      log.enterLoad?.push(a);
      return { ok: true as const };
    },
    deleteOutdoorRide: async (
      ...a: Parameters<typeof real.deleteOutdoorRide>
    ) => {
      log.deleteOutdoorRide?.push(a);
      return { ok: true as const };
    },
    deleteRide: async (...a: Parameters<typeof real.deleteRide>) => {
      log.deleteRide?.push(a);
    },
  };
  const m = await mount(
    <CalendarView
      waiting={waitingRidesFrom(rideStore)}
      commands={commands}
      waitingIds={waitingIds}
      library={lib}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      today={TODAY}
      narrow={false}
    />,
  );
  return { m, calls, log };
};

it("1467-S1 the Calendar lists a waiting Ride through the reader, with no Ride File call", async () => {
  const rides = memoryRideFileStore();
  for (const l of waitingRide) rides.file("w").append(l);
  expect((await listRides(rides))[0]?.name).toBe("Waiting ride");
  const { m, calls, log } = await setup(rides);
  expect(m.text()).toContain("Waiting ride");
  expect(calls.n).toBe(0);
  expect(Object.values(log).flat()).toEqual([]);
});

it("1467-S2 a FIT file picked in a day's menu goes to commands.importFit", async () => {
  const rides = memoryRideFileStore();
  for (const l of waitingRide) rides.file("w").append(l);
  const { m, calls, log } = await setup(rides);
  await m.pickFile("a.fit");
  expect(log.importFit).toHaveLength(1);
  const [files, thresholds] = log.importFit?.[0] ?? [];
  expect(files).toMatchObject([{ name: "a.fit" }]);
  expect(thresholds).toEqual({ ftp: 250, thresholdHeartRate: null });
  expect(m.text()).toContain("a.fit: Imported");
  expect(calls.n).toBe(0);
});

it("1467-S3 an Outdoor Ride's Load and delete go through commands", async () => {
  const rides = await outdoorStore();
  const id = (await rides.ids())[0] ?? "";
  const { m, calls, log } = await setup(rides);
  await m.clickCard("Outdoor");
  await m.type("120");
  await m.submit();
  expect(log.enterLoad).toEqual([
    [id, 120, { ftp: 250, thresholdHeartRate: null }],
  ]);
  const name = (await listRides(rides))[0]?.name ?? "";
  await m.clickWith(`Actions for ${name}`, { currentTarget: null });
  await m.click("Delete this Ride…");
  expect(log.deleteRide).toEqual([[id]]);
  expect(log.deleteOutdoorRide).toEqual([]);
  expect(m.text()).toContain("Weeks");
  expect(calls.n).toBe(0);
});

describe("1468-S1 the Calendar takes no Ride File store", () => {
  it("1468-S1 no Calendar file names rideFiles or RideFileStore, and App passes waiting and commands", async () => {
    const { readFileSync } = await import("node:fs");
    const src = (f: string) =>
      readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
    for (const f of [
      "CalendarView.tsx",
      "AccountCalendar.tsx",
      "DayMenu.tsx",
      "OutdoorRidePanel.tsx",
      "RideHistory.tsx",
    ]) {
      expect(src(f)).not.toMatch(/rideFiles|RideFileStore/);
    }
    const app = src("App.tsx");
    const el = app.slice(app.indexOf("<AccountCalendar"));
    const props = el.slice(0, el.indexOf("/>"));
    expect(props).toContain("waiting=");
    expect(props).toContain("commands=");
    expect(props).not.toContain("rideFiles=");
  });
  it("1468-S2 CalendarView and RideHistory declare waiting and commands without ?", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["CalendarView.tsx", "RideHistory.tsx"]) {
      const s = readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
      expect(s).toMatch(/\n\s+waiting: WaitingRides;/);
      expect(s).toMatch(/\n\s+commands: RideCommands;/);
    }
  });
});

const SENDING = "Sending the waiting Rides…";
const NO_CONN = "No connection to the server.";
const gatedRun = () => {
  let calls = 0;
  const pending: Array<(o: SyncOutcome) => void> = [];
  registerSyncRun("rides", () => {
    calls++;
    return new Promise<SyncOutcome>((r) => pending.push(r));
  });
  return {
    calls: () => calls,
    answer: async (o: SyncOutcome) => {
      await act(async () => {
        pending.shift()?.(o);
      });
      await settle();
    },
  };
};
const waitingMount = () => setup(memoryRideFileStore(), new Set(["w"]));

it("2004-S1 Try again shows sending, disables the button and runs once", async () => {
  const run = gatedRun();
  const { m } = await waitingMount();
  await m.click("Try again");
  expect(m.text()).toContain(SENDING);
  expect(m.attr("Try again", "disabled")).toBe("");
  expect(m.attr("Try again", "aria-busy")).toBe("true");
  await m.press("Try again");
  expect(run.calls()).toBe(1);
});

it("2004-S2 a failed Try again shows why and frees the button", async () => {
  const run = gatedRun();
  const { m } = await waitingMount();
  await m.click("Try again");
  await run.answer({ ok: false, reason: NO_CONN });
  await settle();
  expect(m.text()).toContain(NO_CONN);
  expect(m.text()).not.toContain(SENDING);
  expect(m.attr("Try again", "disabled")).toBeNull();
  expect(m.attr("Try again", "aria-busy")).toBe("false");
  expect(run.calls()).toBe(1);
});

it("2004-S3 a second press clears the reason and a success clears all", async () => {
  const run = gatedRun();
  const { m } = await waitingMount();
  await m.click("Try again");
  await run.answer({ ok: false, reason: NO_CONN });
  await m.click("Try again");
  expect(m.text()).toContain(SENDING);
  expect(m.text()).not.toContain(NO_CONN);
  await run.answer({ ok: true });
  expect(m.text()).not.toContain(SENDING);
  expect(m.text()).not.toContain(NO_CONN);
  expect(m.attr("Try again", "disabled")).toBeNull();
  expect(run.calls()).toBe(2);
});

const dayMount = async (narrow: boolean, planned: boolean) => {
  installDom();
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(250);
  if (planned) await lib.planWorkout("2026-11-03", "Steady", "-60m 100%");
  const rideStore = memoryRideFileStore();
  const m = await mount(
    <CalendarView
      waiting={waitingRidesFrom(rideStore)}
      commands={rideCommandsFrom(rideStore)}
      library={lib}
      initialRides={[]}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      today={TODAY}
      narrow={narrow}
    />,
  );
  return { m, lib };
};

for (const narrow of [true, false]) {
  it(`2423-S1 the picker's Day field plans any coming day (narrow ${narrow})`, async () => {
    const { m, lib } = await dayMount(narrow, false);
    await m.click("Plan a Workout");
    expect(m.dateValue()).toBe("2026-11-01");
    expect(m.text()).toContain("Plan Sun, Nov 1");
    await m.setDate("2026-10-30");
    expect(m.dateValue()).toBe("2026-11-01");
    expect(m.text()).toContain("Plan Sun, Nov 1");
    expect(m.text()).not.toContain("Plan Fri, Oct 30");
    await m.setDate("2026-11-18");
    expect(m.dateValue()).toBe("2026-11-18");
    expect(m.text()).toContain("Plan Wed, Nov 18");
    await m.clickCard("Recovery Spin");
    expect(lib.plans.map((p) => p.date)).toEqual(["2026-11-18"]);
    expect(m.text()).toContain("Planned for Wed, Nov 18");
  });

  it(`2423-S3 the Calendar says Moved and Removed (narrow ${narrow})`, async () => {
    const { m, lib } = await dayMount(narrow, true);
    await m.click("Move to another day");
    await m.setDate("2026-11-05");
    expect(lib.plans.map((p) => p.date)).toEqual(["2026-11-05"]);
    expect(m.text()).toContain("Moved to Thu, Nov 5");
    await m.click("Remove");
    expect(lib.plans).toEqual([]);
    expect(m.text()).toContain("Removed the Planned Workout for Thu, Nov 5");
    expect(m.text()).not.toContain("Moved to");
  });
}
