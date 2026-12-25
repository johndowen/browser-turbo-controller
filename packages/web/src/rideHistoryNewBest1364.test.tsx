import { readFileSync } from "node:fs";
import {
  analyseRide,
  BEST_DURATIONS,
  type FitnessDay,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type PowerAdvice,
  powerBests,
  type RideBests,
  type RideSummary,
} from "@turbo/core";
import { act, type ComponentProps, type ReactElement, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("uplot", () => ({
  default: class {
    destroy() {}
  },
}));

import { FitnessView } from "./FitnessView.js";
import { RideHistory } from "./RideHistory.js";
import {
  useWeaknessForWorkouts,
  WeakestAreaRow,
  weaknessAdvice,
} from "./WeakestArea.js";
import {
  type RideCommands,
  rideCommandsFrom,
  waitingRidesFrom,
} from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");

const summary = (n: number): RideSummary => ({
  id: `r${n}`,
  name: `Ride number ${n}`,
  startedAt: new Date(2026, 10, n, 18).getTime(),
  durationSeconds: 1800 + n,
  load: 10 + n,
  plannedLoad: null,
  loadSource: "power",
  outdoor: false,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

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
    getComputedStyle: () => ({ getPropertyValue: () => "#000" }),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  });
};

const powerLines = (
  start: number,
  watts: number,
  seconds = 120,
  name = "Test",
) => [
  JSON.stringify({
    type: "ride-start",
    ts: start,
    name,
    text: "",
    ftp: 276,
    steps: [],
    heartRateStrap: false,
  }),
  JSON.stringify({ type: "pedal", ts: start + 1 }),
  ...Array.from({ length: seconds }, (_, i) =>
    JSON.stringify({
      type: "sample",
      ts: start + 1000 * (i + 1),
      power: watts,
      heartRate: null,
      cadence: null,
      target: 0,
      adjustment: 0,
    }),
  ),
  JSON.stringify({ type: "finish", ts: start + 1000 * (seconds + 2) }),
];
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
  const button = (label: string, inRow?: string) =>
    (inRow
      ? host.find((n) => n.nodeName === "tr" && n.textContent.includes(inRow))
      : host
    )?.find((n) => n.nodeName === "button" && n.textContent === label) ?? null;
  return {
    text: () => host.textContent,
    click: async (label: string, inRow?: string) => {
      const n = button(label, inRow);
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

beforeEach(() => installDom());

const acct = (id: string, startedAt: number): RideSummary => ({
  ...summary(1),
  id,
  name: `Acct ${id}`,
  startedAt,
});
const day = 86_400_000;
const NOW = new Date(2026, 11, 1, 8).getTime();
const history = (
  rides: RideSummary[],
  files: ReturnType<typeof memoryRideFileStore>,
  downloadRide?: (id: string) => Promise<string[] | null>,
  loadRideBests?: ComponentProps<typeof RideHistory>["loadRideBests"],
) => (
  <RideHistory
    waiting={waitingRidesFrom(files)}
    commands={rideCommandsFrom(files)}
    library={library}
    refreshKey={0}
    onStartRide={() => undefined}
    accountRange={{ rides, plans: [] }}
    downloadRide={downloadRide}
    loadRideBests={loadRideBests}
  />
);

it("1506-S3 a signed-in list with no loadRideBests downloads no Ride and shows no New best", async () => {
  const a = acct("s1a", NOW - 2 * day);
  const b = acct("s1b", NOW - day);
  const linesOf: Record<string, string[]> = {
    s1a: powerLines(a.startedAt, 150),
    s1b: powerLines(b.startedAt, 237),
  };
  const got: string[] = [];
  const m = await mount(
    history([a, b], memoryRideFileStore(), async (id) => {
      got.push(id);
      return linesOf[id] ?? null;
    }),
  );
  expect(m.text()).toContain("Acct s1a");
  expect(m.text()).toContain("Acct s1b");
  expect(m.text()).not.toContain("New best");
  expect(got).toEqual([]);
});

it("1364-S2 an older, higher Ride outside the recent weeks stops a New best line", async () => {
  const o = acct("s2o", NOW - 100 * day);
  const r = acct("s2r", NOW - 20 * day);
  const n = acct("s2n", NOW - 10 * day);
  const z = acct("s2z", NOW - 2 * day);
  const watts: Record<string, number> = {
    s2o: 331,
    s2r: 151,
    s2n: 213,
    s2z: 451,
  };
  const m = await mount(
    history([o, r, n, z], memoryRideFileStore(), undefined, async () =>
      [o, r, n, z].map((x) => ({
        id: x.id,
        startedAt: x.startedAt,
        bests: [watts[x.id] ?? 0, null, null, null],
        outdoor: false,
      })),
    ),
  );
  expect(m.text()).toMatch(/New best: [^,]+, 451 W/);
  expect(m.text()).not.toContain("213 W");
});

it("1364-S3 a signed-in list renders all 12 account Rides newest first and reads no Ride File", () => {
  const rides = Array.from({ length: 12 }, (_, i) => summary(i + 1));
  let reads = 0;
  const files = memoryRideFileStore();
  const html = renderToStaticMarkup(
    history(rides, {
      ...files,
      read: async (id: string) => {
        reads++;
        return files.read(id);
      },
    }),
  );
  const at = (n: number) => html.indexOf(`Ride number ${n}<`);
  for (let n = 1; n < 12; n++) expect(at(n + 1)).toBeLessThan(at(n));
  expect(at(1)).toBeGreaterThan(-1);
  expect(reads).toBe(0);
});

it("1364-S4 a signed-out list still shows New best for a later device Ride", async () => {
  const files = memoryRideFileStore();
  for (const [id, start, w] of [
    ["s4a", NOW - 2 * day, 150],
    ["s4b", NOW - day, 239],
  ] as const)
    for (const l of powerLines(start, w)) files.file(id).append(l);
  const m = await mount(
    <RideHistory
      waiting={waitingRidesFrom(files)}
      commands={rideCommandsFrom(files)}
      library={library}
      refreshKey={0}
      onStartRide={() => undefined}
    />,
  );
  expect(m.text()).toMatch(/New best: [^,]+, 239 W/);
});

const failingFiles = (reads: string[]) => ({
  ...memoryRideFileStore(),
  read: async (id: string) => {
    reads.push(id);
    throw new Error("Ride File read");
  },
});
const bestsOf = (
  id: string,
  ago: number,
  bests: (number | null)[],
): RideBests => ({
  id,
  startedAt: Date.now() - ago * day,
  bests,
  outdoor: false,
});

function Probe(props: {
  load: () => Promise<readonly RideBests[] | null>;
  files: ReturnType<typeof memoryRideFileStore>;
}) {
  const advice = useWeaknessForWorkouts({
    library,
    waiting: useMemo(() => waitingRidesFrom(props.files), [props.files]),
    account: { riderWeight: 75, birthYear: new Date().getFullYear() - 45 },
    accountDays: [],
    signedIn: true,
    loadRideBests: props.load,
    accountWorkouts: [],
    startingForm: null,
  });
  return <WeakestAreaRow advice={advice} onOpen={() => undefined} />;
}

it("1401-S1 the weakest area on Fitness and Workouts comes from the account's bests, with no Ride File read", async () => {
  const answerRides = [
    bestsOf("A", 20, [900, 400, 300, 250]),
    bestsOf("B", 40, [null, null, null, 280]),
    bestsOf("C", 120, [null, null, null, 400]),
    bestsOf("D", 10, [null, null, null, null]),
  ];
  const reads: string[] = [];
  let requests = 0;
  const load = async () => {
    requests++;
    return answerRides;
  };
  const account = { riderWeight: 75, birthYear: new Date().getFullYear() - 45 };
  const expected = weaknessAdvice({
    library,
    account,
    bests: [answerRides[0], answerRides[1]].filter(
      (r): r is RideBests => r !== undefined,
    ),
    rides: [],
    own: [],
    form: 0,
  });
  const sentence = expected.profile.weakest?.sentence ?? "missing";
  const days: FitnessDay[] = Array.from({ length: 20 }, (_, i) => ({
    date: `2030-01-${String(i + 1).padStart(2, "0")}`,
    load: 50,
    fitness: 10,
    fatigue: 10,
    form: 0,
  }));
  const fitness = await mount(
    <FitnessView
      library={library}
      waiting={waitingRidesFrom(failingFiles(reads))}
      refreshKey={0}
      startingForm={null}
      onStartRide={() => undefined}
      accountDays={days}
      signedIn
      accountSettings={account}
      loadRideBests={load}
    />,
  );
  expect(requests).toBe(1);
  expect(fitness.text()).toContain(sentence);
  expect(fitness.text()).toContain("Rides in the last 90 days");
  expect(fitness.text()).not.toContain("Based on Rides on this device");
  const workouts = await mount(
    <Probe load={load} files={failingFiles(reads)} />,
  );
  expect(requests).toBe(2);
  const suggestions = expected.suggestions.map((x) => x.name);
  expect(suggestions.length).toBeGreaterThan(0);
  for (const name of suggestions) expect(workouts.text()).toContain(name);
  expect(reads).toEqual([]);
});

it("1401-S2 a New best line judges against the account's bests, with one request and no Ride File read", async () => {
  const o = acct("o", NOW - 100 * day);
  const r = acct("r", NOW - 20 * day);
  const p = acct("p", NOW - 5 * day);
  const z = acct("z", NOW - 2 * day);
  const answer: RideBests[] = [
    {
      id: "o",
      startedAt: o.startedAt,
      bests: [1000, null, null, 331],
      outdoor: false,
    },
    {
      id: "r",
      startedAt: r.startedAt,
      bests: [900, null, null, 213],
      outdoor: false,
    },
    {
      id: "p",
      startedAt: p.startedAt,
      bests: [null, null, null, null],
      outdoor: false,
    },
    {
      id: "z",
      startedAt: z.startedAt,
      bests: [800, null, null, 451],
      outdoor: false,
    },
  ];
  const reads: string[] = [];
  let requests = 0;
  const m = await mount(
    <RideHistory
      waiting={waitingRidesFrom(failingFiles(reads))}
      commands={rideCommandsFrom(failingFiles(reads))}
      library={library}
      refreshKey={0}
      onStartRide={() => undefined}
      accountRange={{ rides: [r, p, z], plans: [] }}
      downloadRide={async (id) => {
        reads.push(id);
        throw new Error("download");
      }}
      loadRideBests={async () => {
        requests++;
        return answer;
      }}
    />,
  );
  expect(requests).toBe(1);
  expect(m.text()).toMatch(/New best: [^,]+, 451 W/);
  expect(m.text()).not.toContain("213 W");
  expect(m.text()).not.toContain("800 W");
  expect(m.text()).not.toContain("900 W");
  expect(reads).toEqual([]);
});

it("1401-S3 a signed-out later 200 W Ride shows no New best line", async () => {
  const files = memoryRideFileStore();
  for (const [id, start, w] of [
    ["s3a", NOW - 2 * day, 250],
    ["s3b", NOW - day, 200],
  ] as const)
    for (const l of powerLines(start, w)) files.file(id).append(l);
  const m = await mount(
    <RideHistory
      waiting={waitingRidesFrom(files)}
      commands={rideCommandsFrom(files)}
      library={library}
      refreshKey={0}
      onStartRide={() => undefined}
    />,
  );
  expect(m.text()).toMatch(/New best: [^,]+, 250 W/);
  expect(m.text()).not.toContain("200 W");
});

const spyStore = () => {
  const calls: string[] = [];
  const spy = (name: string) => (): never => {
    calls.push(name);
    throw new Error(`Ride File store ${name}`);
  };
  return {
    calls,
    store: { ids: spy("ids"), read: spy("read"), file: spy("file") },
  };
};
const named = (n: string, id: string, startedAt: number): RideSummary => ({
  ...summary(1),
  id,
  name: n,
  startedAt,
});

it("1465-S1 Ride History opens an account Ride and a waiting Ride through the reader and never the Ride File store", async () => {
  const spy = spyStore();
  const w = named("Waiting ride", "w", NOW);
  const u = named("Uploaded ride", "u", NOW - day);
  const lineReads: string[] = [];
  const reader = {
    list: async () => [w],
    lines: async (id: string) => {
      lineReads.push(id);
      return id === "w" ? powerLines(NOW, 150, 120, "Waiting ride") : null;
    },
  };
  const loaded: string[] = [];
  const unused = async (): Promise<never> => {
    throw new Error("not used");
  };
  const commands: RideCommands = {
    importFit: unused,
    syncIntervals: unused,
    enterLoad: unused,
    deleteOutdoorRide: unused,
    deleteRide: async () => undefined,
  };
  const history = (
    <RideHistory
      waiting={reader}
      commands={commands}
      library={library}
      refreshKey={0}
      onStartRide={() => undefined}
      accountRange={{ rides: [u], plans: [] }}
      heldRides={[w]}
      loadRide={async (id) => {
        loaded.push(id);
        return {
          kind: "found",
          analysis: analyseRide(powerLines(NOW, 150, 120, "Uploaded ride")),
          hasPower: true,
        };
      }}
    />
  );
  const m = await mount(history);
  expect(m.text()).toContain("Uploaded ride");
  expect(m.text()).toContain("Waiting ride");
  await m.click("Open", "Uploaded ride");
  expect(m.text()).toContain("Uploaded ride");
  await m.unmount();
  const m2 = await mount(history);
  await m2.click("Open", "Waiting ride");
  expect(m2.text()).toContain("Waiting ride");
  expect(loaded).toEqual(["u"]);
  expect(lineReads).not.toContain("u");
  expect(spy.calls).toEqual([]);
});

it("1465-S2 Ride History deletes a waiting Ride through the commands and never the Ride File store", async () => {
  const spy = spyStore();
  const files = memoryRideFileStore();
  for (const [id, start, n] of [
    ["w", NOW, "Waiting ride"],
    ["v", NOW - day, "Other ride"],
  ] as const)
    for (const l of powerLines(start, 150, 120, n)) files.file(id).append(l);
  const deleted: string[] = [];
  const real = rideCommandsFrom(files);
  Object.assign(globalThis, { confirm: () => true });
  const m = await mount(
    <RideHistory
      waiting={waitingRidesFrom(files)}
      commands={{
        ...real,
        deleteRide: async (id: string) => {
          deleted.push(id);
          await real.deleteRide(id);
        },
      }}
      library={library}
      refreshKey={0}
      onStartRide={() => undefined}
    />,
  );
  await m.click("Delete…", "Waiting ride");
  expect(deleted).toEqual(["w"]);
  expect(m.text()).toContain("Other ride");
  expect(m.text()).not.toContain("Waiting ride");
  expect(spy.calls).toEqual([]);
});

it("1405-S1 Fitness, Workouts and the weakest area read no Ride File store, and App passes waiting", () => {
  for (const f of ["FitnessView", "AccountWorkouts", "WeakestArea"]) {
    const src = readFileSync(new URL(`./${f}.tsx`, import.meta.url), "utf8");
    expect(src).not.toContain("rideFiles");
    expect(src).not.toContain("RideFileStore");
  }
  const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
  for (const tag of ["<AccountFitness", "<AccountWorkouts"]) {
    const props = app.slice(app.indexOf(tag)).split("/>")[0] ?? "";
    expect(props).toContain("waiting=");
    expect(props).not.toContain("rideFiles=");
  }
});

it("1405-S2 the FitnessView props type declares waiting: WaitingRides with no ?", () => {
  const src = readFileSync(
    new URL("./FitnessView.tsx", import.meta.url),
    "utf8",
  );
  expect(src).toMatch(/\n\s*waiting: WaitingRides;/);
  expect(src).not.toContain("waiting?:");
});

function Spy(props: {
  files: ReturnType<typeof memoryRideFileStore>;
  seen: (PowerAdvice | null)[];
}) {
  const advice = useWeaknessForWorkouts({
    library,
    waiting: useMemo(() => waitingRidesFrom(props.files), [props.files]),
    account: { riderWeight: 75, birthYear: new Date().getFullYear() - 45 },
    accountDays: [],
    signedIn: false,
    accountWorkouts: [],
    startingForm: null,
  });
  props.seen.push(advice);
  return null;
}

it("1405-S3 a signed-out weakest area uses the waiting Rides' 20-minute best", async () => {
  const files = memoryRideFileStore();
  for (const l of powerLines(NOW - day, 250, 1500)) files.file("s5").append(l);
  const seen: (PowerAdvice | null)[] = [];
  await mount(<Spy files={files} seen={seen} />);
  const last = seen[seen.length - 1];
  const twenty = BEST_DURATIONS.findIndex((d) => d.seconds === 1200);
  expect(last?.profile.percentiles[twenty]).not.toBeNull();
  expect(last?.profile.percentiles[twenty]).toBeDefined();
});

function OnceProbe(props: {
  files: ReturnType<typeof memoryRideFileStore>;
  loadRideBests: () => Promise<readonly never[]>;
}) {
  const waiting = useMemo(() => waitingRidesFrom(props.files), [props.files]);
  useWeaknessForWorkouts({
    library,
    waiting,
    account: {},
    accountDays: [],
    signedIn: true,
    accountWorkouts: [],
    startingForm: { fitness: 67, fatigue: 57, asOf: "2026-12-20" },
    loadRideBests: props.loadRideBests,
  });
  return null;
}

it("1691-S1 a starting Fitness set asks for Ride bests once, not after every render", async () => {
  const files = memoryRideFileStore();
  let calls = 0;
  const loadRideBests = () => {
    calls += 1;
    return calls <= 3 ? Promise.resolve([]) : new Promise<never>(() => {});
  };
  const el = document.createElement("div");
  await act(async () => {
    createRoot(el).render(
      <OnceProbe files={files} loadRideBests={loadRideBests} />,
    );
  });
  await act(async () => {
    for (let i = 0; i < 200; i++) await Promise.resolve();
  });
  expect(calls).toBe(1);
});

const LONG = "-20m 55%\n-200m 95%\n-20m 50%";
const longRig = async () => {
  const device = await Library.open(memoryLibraryStore(), () => "d1");
  await device.setFtp(250);
  await device.create("Device Long Threshold", LONG);
  const waiting = {
    list: async () => [
      {
        ...summary(1),
        id: "w1",
        name: "Long",
        startedAt: Date.now() - 20 * day,
        durationSeconds: 14400,
      },
    ],
    lines: async () => null,
  };
  const load = async () => [bestsOf("A", 20, [900, 400, 300, 250])];
  const account = { riderWeight: 75, birthYear: new Date().getFullYear() - 45 };
  const accountWorkouts = [
    { id: "a1", name: "Account Long Threshold", text: LONG },
  ];
  return { device, waiting, load, account, accountWorkouts };
};

function LongRow(r: Awaited<ReturnType<typeof longRig>>) {
  const advice = useWeaknessForWorkouts({
    library: r.device,
    waiting: r.waiting,
    account: r.account,
    accountDays: [],
    signedIn: true,
    loadRideBests: r.load,
    accountWorkouts: r.accountWorkouts,
    startingForm: null,
  });
  return <WeakestAreaRow advice={advice} onOpen={() => undefined} />;
}

it("1962-S2 the weakest area row names the account's Workout, not the device's", async () => {
  const r = await longRig();
  const m = await mount(<LongRow {...r} />);
  expect(m.text()).toContain("Account Long Threshold");
  expect(m.text()).not.toContain("Device Long Threshold");
});

it("1962-S3 Fitness suggests the account's Workout, not the device's", async () => {
  const r = await longRig();
  const days: FitnessDay[] = Array.from({ length: 20 }, (_, i) => ({
    date: `2030-01-${String(i + 1).padStart(2, "0")}`,
    load: 50,
    fitness: 10,
    fatigue: 10,
    form: 0,
  }));
  const m = await mount(
    <FitnessView
      library={r.device}
      waiting={r.waiting}
      refreshKey={0}
      startingForm={null}
      onStartRide={() => undefined}
      accountDays={days}
      signedIn
      accountSettings={r.account}
      loadRideBests={r.load}
      accountWorkouts={r.accountWorkouts}
    />,
  );
  expect(m.text()).toContain("Account Long Threshold");
  expect(m.text()).not.toContain("Device Long Threshold");
});

it("1981-S3 the Best power card's W/kg uses the account's weight, not the device's", async () => {
  const device = await Library.open(memoryLibraryStore(), () => "id");
  await device.setRiderWeight(70);
  const days: FitnessDay[] = Array.from({ length: 20 }, (_, i) => ({
    date: `2030-01-${String(i + 1).padStart(2, "0")}`,
    load: 50,
    fitness: 10,
    fatigue: 10,
    form: 0,
  }));
  const m = await mount(
    <FitnessView
      library={device}
      waiting={waitingRidesFrom(memoryRideFileStore())}
      refreshKey={0}
      startingForm={null}
      onStartRide={() => undefined}
      accountDays={days}
      signedIn
      accountSettings={{ riderWeight: 62 }}
      loadAccountBests={async () => ({
        bests: powerBests([bestsOf("A", 20, [310, null, null, null])], null),
        uncounted: 0,
      })}
    />,
  );
  expect(m.text()).toContain("5.00 W/kg");
  expect(m.text()).not.toContain("4.43 W/kg");
});
