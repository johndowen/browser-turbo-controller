import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";
import "fake-indexeddb/auto";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { IDBFactory } from "fake-indexeddb";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountCalendar } from "./AccountCalendar.js";
import { AccountWorkouts } from "./AccountWorkouts.js";
import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";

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

const auth: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const HILL = { id: "a1", name: "Hill Repeats", text: "-10m 60%\n-20m 90%" };
const NEW_TEXT = "-10m 60%\n-25m 90%";
const LOCAL = { id: "l1", name: "Local One", text: "-30m 70%" };
const noop = () => undefined;

type Stored = { id: string; name: string; text: string };
let account: Stored[] = [];
let puts: Stored[] = [];
let planPuts: Stored[] = [];
let urls: string[] = [];
let never = false;
let editorLib: Library;

beforeEach(async () => {
  editorLib = await libraryWith([]);
  installDom();
  Object.assign(globalThis, { indexedDB: new IDBFactory() });
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_test_1196");
  authModule.resetAuthForTests?.(async () => auth);
  onlineManager.setOnline(true);
  account = [];
  puts = [];
  planPuts = [];
  urls = [];
  never = false;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    urls.push(`${init?.method ?? "GET"} ${url}`);
    if (init?.method === "PUT") {
      (String(url).includes("workouts") ? puts : planPuts).push(
        JSON.parse(String(init.body)),
      );
      return new Response("{}");
    }
    if (String(url).includes("workouts")) {
      if (never) return new Promise<Response>(() => undefined);
      return new Response(JSON.stringify({ workouts: account }));
    }
    return new Response(JSON.stringify({ rides: [], plans: [] }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  authModule.resetAuthForTests?.();
  onlineManager.setOnline(true);
});

const settle = async () => {
  for (let i = 0; i < 60; i++)
    await act(async () => {
      await Promise.resolve();
    });
};

const libraryWith = async (workouts: Stored[], ftp: number | null = 200) => {
  const ids = workouts.map((w) => w.id);
  const lib = await Library.open(
    memoryLibraryStore(),
    () => ids.shift() ?? "x",
  );
  if (ftp !== null) await lib.setFtp(ftp);
  for (const w of workouts) await lib.create(w.name, w.text);
  return lib;
};

type Cmp = { onRide?: (w: { name: string; text: string }) => void };

const isElement = (n: unknown): n is Element => n instanceof FakeNode;

const mount = async (element: () => ReactElement) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(["workouts"], account);
  const host = new FakeNode("div");
  const hostElement: unknown = host;
  if (!isElement(hostElement)) throw new Error("host is not an element");
  const root = createRoot(hostElement);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>{element()}</QueryClientProvider>,
    );
  });
  await settle();
  const propsOf = (n: FakeNode | null) => {
    const key = n && Object.keys(n).find((k) => k.startsWith("__reactProps$"));
    const props: unknown = key && n ? Reflect.get(n, key) : {};
    return props instanceof Object
      ? Object.fromEntries(Object.entries(props))
      : {};
  };
  const call = async (n: FakeNode | null, prop: string, ...args: unknown[]) => {
    const fn = propsOf(n)[prop];
    if (typeof fn !== "function") throw new Error(`no ${prop} to call`);
    await act(async () => {
      fn(...args);
    });
    await settle();
  };
  const button = (label: string) =>
    host.find(
      (n) =>
        n.nodeName === "button" &&
        (n.textContent === label || n.attrs["aria-label"] === label),
    );
  const card = (name: string) =>
    host.find(
      (n) =>
        n.nodeName === "button" &&
        (n.attrs.class ?? "").includes("wk-workout") &&
        n.textContent.startsWith(name),
    );
  const field = (tag: string, cls?: string) =>
    host.find(
      (n) => n.nodeName === tag && (cls === undefined || n.attrs.class === cls),
    );
  return {
    text: () => host.textContent,
    click: (label: string) => call(button(label), "onClick"),
    pick: (name: string) => call(card(name), "onClick"),
    openPlanAhead: () =>
      call(
        host.find(
          (n) =>
            n.nodeName === "button" && n.textContent.startsWith("Plan ahead"),
        ),
        "onClick",
      ),
    has: (label: string) => button(label) !== null,
    isDisabled: (label: string) => propsOf(button(label)).disabled === true,
    clickFirstPlan: () =>
      call(
        host.find((n) =>
          (n.attrs["aria-label"] ?? "").startsWith("Plan a Workout on"),
        ),
        "onClick",
      ),
    setName: (value: string) =>
      call(field("input", "wk-name"), "onChange", {
        target: { value },
        currentTarget: { value },
      }),
    zoneOption: (name: string) =>
      host.find((n) => n.nodeName === "option" && n.textContent === name),
    typeText: (value: string) =>
      call(field("textarea"), "onChange", {
        target: { value },
        currentTarget: { value },
      }),
    nameValue: () => String(propsOf(field("input", "wk-name")).value),
    textValue: () => String(propsOf(field("textarea")).value),
    current: () =>
      host.find((n) => n.attrs["aria-current"] === "true")?.textContent ?? null,
  };
};

const count = (text: string, what: string) => text.split(what).length - 1;

const screenFor = (lib: Library, props: Cmp & Record<string, unknown> = {}) => (
  <AccountWorkouts
    library={lib}
    ftp={200}
    onChange={noop}
    onRide={noop}
    onOpenSettings={noop}
    {...props}
  />
);
const editorFor = (lib: Library, workouts: Stored[], extra = {}) =>
  renderToStaticMarkup(
    <WorkoutsScreen
      library={lib}
      ftp={200}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
      accountWorkouts={workouts}
      initialView={{ kind: "edit", isNew: false }}
      {...extra}
    />,
  );
const listFor = (lib: Library, workouts: Stored[]) =>
  renderToStaticMarkup(
    <WorkoutsScreen
      library={lib}
      ftp={200}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
      accountWorkouts={workouts}
      initialSource="mine"
      initialQuery=""
    />,
  );
const pickerFor = (lib: Library, workouts: Stored[]) =>
  renderToStaticMarkup(
    <PlanningCalendar
      library={lib}
      onChange={noop}
      today="2026-12-10"
      initialPickDate="2026-12-12"
      accountWorkouts={workouts}
    />,
  );

const openDetailEdit = async (lib: Library, props: Cmp = {}) => {
  const m = await mount(() =>
    screenFor(lib, { initialSource: "mine", initialQuery: "", ...props }),
  );
  await m.pick("Hill Repeats");
  await m.click("Edit");
  return m;
};

it("1196-S1 the editor opened through New Workout lists the account's Workouts", async () => {
  account = [HILL];
  const m = await mount(() => screenFor(editorLib));
  await m.click("New Workout");
  expect(m.text()).toContain("Hill Repeats");
  expect(m.text()).not.toContain("No Workouts yet");
});

it("1196-S2 opening Hill Repeats from the list and pressing Edit fills the editor from the account", async () => {
  account = [HILL];
  const m = await openDetailEdit(editorLib);
  expect(m.nameValue()).toBe("Hill Repeats");
  expect(m.textValue()).toBe(HILL.text);
  expect(m.current()).toBe("Hill Repeats");
});

it("1196-S3 saving an account-only Workout goes to the account and not the device library", async () => {
  account = [HILL];
  const m = await openDetailEdit(editorLib);
  await m.typeText(NEW_TEXT);
  await m.click("Save");
  expect(puts.map((p) => ({ id: p.id, name: p.name, text: p.text }))).toEqual([
    { id: "a1", name: "Hill Repeats", text: NEW_TEXT },
  ]);
  expect(editorLib.workouts).toHaveLength(0);
  expect(m.nameValue()).toBe("Hill Repeats");
  expect(m.textValue()).toBe(NEW_TEXT);
  expect(m.text()).not.toContain("Unsaved changes");
});

it("1196-S4 the Calendar's picker lists the account's Workouts and plans the one picked", async () => {
  account = [HILL];
  const m = await mount(() => (
    <AccountCalendar
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={editorLib}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={noop}
      onStartRide={noop}
      narrow={false}
      today="2026-12-10"
    />
  ));
  await m.openPlanAhead();
  await m.clickFirstPlan();
  await m.click("Mine");
  expect(m.text()).toContain("Hill Repeats");
  expect(m.text()).not.toContain("No Workouts match");
  await m.pick("Hill Repeats");
  expect(planPuts.map((p) => ({ name: p.name, text: p.text }))).toEqual([
    { name: "Hill Repeats", text: HILL.text },
  ]);
});

it("1196-S5 the zone filter offers Threshold for an account-only Z4 Workout", async () => {
  account = [HILL];
  const m = await mount(() => screenFor(editorLib, { initialSource: "mine" }));
  const option = m.zoneOption("Threshold");
  expect(option?.attrs.disabled).toBeUndefined();
});

it("1196-S6 signed out the device Workout is listed once in each place and its edit updates the device library", async () => {
  const lib = await libraryWith([LOCAL]);
  expect(count(editorFor(lib, []), ">Local One<")).toBe(1);
  expect(count(pickerFor(lib, []), ">Local One<")).toBe(1);
  expect(count(listFor(lib, []), ">Local One<")).toBe(1);
  await lib.update("l1", "Local One", NEW_TEXT);
  expect(lib.find("l1")?.text).toBe(NEW_TEXT);
});

it("1196-S7 a Workout in both the account and the device is listed once", async () => {
  const lib = await libraryWith([HILL]);
  for (const html of [
    editorFor(lib, [HILL]),
    pickerFor(lib, [HILL]),
    listFor(lib, [HILL]),
  ])
    expect(count(html, ">Hill Repeats<")).toBe(1);
});

it("1196-S8 account and device Workouts are all listed once", async () => {
  const lib = await libraryWith([LOCAL]);
  for (const html of [
    editorFor(lib, [HILL]),
    pickerFor(lib, [HILL]),
    listFor(lib, [HILL]),
  ]) {
    expect(count(html, ">Hill Repeats<")).toBe(1);
    expect(count(html, ">Local One<")).toBe(1);
  }
});

it("1196-S9 one entry for a shared id, named as the Workouts list names it", async () => {
  const lib = await libraryWith([{ ...HILL, name: "Hill Repeats (old)" }]);
  const shown = listFor(lib, [HILL]).includes("Hill Repeats (old)")
    ? "Hill Repeats (old)"
    : "Hill Repeats";
  for (const html of [editorFor(lib, [HILL]), pickerFor(lib, [HILL])]) {
    expect(count(html, `>${shown}<`)).toBe(1);
    expect(html).toContain(shown);
  }
});

it("1196-S10 the picker shows Starter Workouts and the device's at once while the account answer is pending", async () => {
  never = true;
  const lib = await libraryWith([LOCAL]);
  const m = await mount(() => (
    <AccountCalendar
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={lib}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={noop}
      onStartRide={noop}
      narrow={false}
      today="2026-12-10"
    />
  ));
  await m.openPlanAhead();
  await m.clickFirstPlan();
  expect(m.text()).toContain("Local One");
  expect(m.text()).toContain("Recovery Spin");
  const workoutUrls = urls.filter((u) => u.includes("workouts"));
  expect(workoutUrls.every((u) => u === "GET /api/records-workouts")).toBe(
    true,
  );
});

it("1196-S11 a new Workout is created on the device and saved to the account", async () => {
  const lib = await libraryWith([]);
  const m = await mount(() => screenFor(lib));
  await m.click("New Workout");
  await m.click("Cancel");
  await m.typeText("-10m 60%");
  await m.setName("Fresh");
  await m.click("Save");
  expect(lib.workouts.map((w) => w.name)).toEqual(["Fresh"]);
  expect(puts).toHaveLength(1);
  expect(puts[0]).toMatchObject({ name: "Fresh", text: "-10m 60%" });
  expect(puts[0]?.id).toBe(lib.workouts[0]?.id);
});

it("1196-S12 saving a device Workout updates the device and the account", async () => {
  const lib = await libraryWith([LOCAL]);
  const m = await mount(() =>
    screenFor(lib, { initialSource: "mine", initialQuery: "" }),
  );
  await m.pick("Local One");
  await m.click("Edit");
  await m.typeText(NEW_TEXT);
  await m.click("Save");
  expect(lib.find("l1")?.text).toBe(NEW_TEXT);
  expect(puts).toHaveLength(1);
  expect(puts[0]).toMatchObject({ id: "l1", text: NEW_TEXT });
});

it("1196-S13 offline the account Workout's save control needs a connection", async () => {
  account = [HILL];
  onlineManager.setOnline(false);
  const m = await openDetailEdit(editorLib);
  expect(m.has("Needs a connection to save")).toBe(true);
  expect(m.isDisabled("Needs a connection to save")).toBe(true);
});

it("1196-S14 offline Start ride on an account-only Workout rides it at once", async () => {
  account = [HILL];
  onlineManager.setOnline(false);
  const rides: { name: string; text: string }[] = [];
  const m = await openDetailEdit(editorLib, {
    onRide: (w) => void rides.push(w),
  });
  const before = urls.length;
  await m.click("Start ride");
  expect(rides.map((r) => ({ name: r.name, text: r.text }))).toEqual([
    { name: "Hill Repeats", text: HILL.text },
  ]);
  expect(urls.length).toBe(before);
});

it("1196-S15 duplicating an account-only Workout creates a device copy and saves it to the account", async () => {
  account = [HILL];
  const m = await openDetailEdit(editorLib);
  await m.click("Duplicate");
  expect(m.nameValue()).toBe("Hill Repeats (copy)");
  expect(m.textValue()).toBe(HILL.text);
  expect(m.text()).toContain('Duplicated as "Hill Repeats (copy)"');
  expect(editorLib.workouts.map((w) => w.name)).toEqual([
    "Hill Repeats (copy)",
  ]);
  expect(puts).toHaveLength(1);
  expect(puts[0]?.name).toBe("Hill Repeats (copy)");
  expect(puts[0]?.id).not.toBe("a1");
});

it("1196-S16 (superseded by 1368-S1) an account-only Workout now has Delete, as a device one does", async () => {
  account = [HILL];
  const lib = await libraryWith([LOCAL]);
  const m = await openDetailEdit(lib);
  expect(m.has("Delete")).toBe(true);
  expect(m.text()).not.toContain("Deleted");
  expect(
    editorFor(lib, [], {
      initialView: { kind: "edit", id: "l1", isNew: false },
    }),
  ).toContain("Delete");
});

it("1196-S17 the existing calendar tests' starting state still lists the device Workout once", async () => {
  account = [];
  const lib = await libraryWith([LOCAL]);
  expect(count(editorFor(lib, []), ">Local One<")).toBe(1);
});
