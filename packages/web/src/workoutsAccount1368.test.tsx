import "fake-indexeddb/auto";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { Library, memoryLibraryStore, STARTER_WORKOUTS } from "@turbo/core";
import { IDBFactory } from "fake-indexeddb";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountWorkouts } from "./AccountWorkouts.js";
import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";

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
const noop = () => undefined;

type Stored = { id: string; name: string; text: string };
let account: Stored[] = [];
let puts: Stored[] = [];
let planPuts: Stored[] = [];
let urls: string[] = [];
let never = false;
let plansPending = false;
let refuse = false;
let deletes: { url: string; auth: string | undefined }[] = [];
const headers = (i: RequestInit) =>
  Object.fromEntries(Object.entries(i.headers ?? {}));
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
  plansPending = false;
  refuse = false;
  deletes = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    urls.push(`${init?.method ?? "GET"} ${url}`);
    if (init?.method === "DELETE") {
      deletes.push({ url: String(url), auth: headers(init).Authorization });
      if (refuse)
        return new Response(JSON.stringify({ error: "Not yours." }), {
          status: 400,
        });
      account = account.filter((w) => !String(url).endsWith(`id=${w.id}`));
      return new Response("{}");
    }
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
    if (plansPending && String(url).includes("records-plans"))
      return new Promise<Response>(() => undefined);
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
    chooseFile: (name: string, contents: string) =>
      call(
        host.find((n) => propsOf(n).type === "file"),
        "onChange",
        {
          target: {
            value: name,
            files: [{ name, text: async () => contents }],
          },
        },
      ),
    nameValue: () => String(propsOf(field("input", "wk-name")).value),
    textValue: () => String(propsOf(field("textarea")).value),
    current: () =>
      host.find((n) => n.attrs["aria-current"] === "true")?.textContent ?? null,
  };
};

const screenFor = (lib: Library) => (
  <AccountWorkouts
    library={lib}
    ftp={200}
    onChange={noop}
    onRide={noop}
    onOpenSettings={noop}
    initialSource="mine"
    initialQuery=""
  />
);
const openEdit = async (lib: Library, name: string) => {
  const m = await mount(() => screenFor(lib));
  await m.pick(name);
  await m.click("Edit");
  return m;
};
const confirmWith = (answer: boolean) =>
  Object.assign(globalThis, { confirm: () => answer });

it("1368-S1 an account-only Workout can be deleted from the account", async () => {
  account = [HILL];
  const m = await openEdit(editorLib, "Hill Repeats");
  expect(m.has("Delete")).toBe(true);
  confirmWith(false);
  await m.click("Delete");
  expect(deletes).toHaveLength(0);
  expect(m.nameValue()).toBe("Hill Repeats");
  confirmWith(true);
  await m.click("Delete");
  expect(deletes).toEqual([
    { url: "/api/records-workouts?id=a1", auth: "Bearer tok" },
  ]);
  expect(m.text()).toContain('Deleted "Hill Repeats"');
  expect(m.text()).not.toContain(">Hill Repeats<");
  expect(m.nameValue()).toBe("New Workout");
});

it("1368-S1 a refused delete keeps the Workout and shows an error", async () => {
  account = [HILL];
  refuse = true;
  const m = await openEdit(editorLib, "Hill Repeats");
  confirmWith(true);
  await m.click("Delete");
  expect(m.nameValue()).toBe("Hill Repeats");
  expect(m.text()).toContain("Could not delete");
});

it("1899-S4 a refused delete shows the name and the reason", async () => {
  account = [HILL];
  refuse = true;
  const m = await openEdit(editorLib, "Hill Repeats");
  confirmWith(true);
  await m.click("Delete");
  expect(m.nameValue()).toBe("Hill Repeats");
  expect(m.text()).toContain('Could not delete "Hill Repeats"');
  expect(m.text()).toContain("Not yours.");
});

it("1368-S1 offline the delete control needs a connection and removes nothing", async () => {
  account = [HILL];
  const m = await openEdit(editorLib, "Hill Repeats");
  await act(async () => onlineManager.setOnline(false));
  await settle();
  expect(m.has("Needs a connection to delete")).toBe(true);
  expect(m.isDisabled("Needs a connection to delete")).toBe(true);
  expect(deletes).toHaveLength(0);
});

it("1368-S2 a Workout on the device and in the account is removed from both", async () => {
  const lib = await libraryWith([HILL]);
  account = [HILL];
  const m = await openEdit(lib, "Hill Repeats");
  confirmWith(true);
  await m.click("Delete");
  expect(lib.find("a1")).toBeDefined();
  expect(deletes.map((d) => d.url)).toEqual(["/api/records-workouts?id=a1"]);
  expect(account).toEqual([]);
  expect(m.text()).not.toContain(">Hill Repeats<");
});

it("1368-S2 offline neither copy of a Workout is removed", async () => {
  const lib = await libraryWith([HILL]);
  account = [HILL];
  const m = await openEdit(lib, "Hill Repeats");
  await act(async () => onlineManager.setOnline(false));
  await settle();
  expect(m.isDisabled("Needs a connection to delete")).toBe(true);
  expect(lib.find("a1")).toBeDefined();
  expect(deletes).toHaveLength(0);
});

const fields = (ws: Stored[]) =>
  ws.map(({ id, name, text }) => ({ id, name, text }));

const allScreen = (lib: Library) => (
  <AccountWorkouts
    library={lib}
    ftp={200}
    onChange={noop}
    onRide={noop}
    onOpenSettings={noop}
    initialSource="all"
    initialQuery=""
    newId={() => "n1"}
  />
);

it("1956-S3 Save to Workout Library and Duplicate save to the account only", async () => {
  account = [HILL];
  const starter = STARTER_WORKOUTS.find((w) => w.name === "Recovery Spin");
  const m = await mount(() => allScreen(editorLib));
  await m.pick("Recovery Spin");
  await m.click("Save to Workout Library");
  expect(fields(puts)).toEqual([
    { id: "n1", name: "Recovery Spin", text: starter?.text },
  ]);
  expect(editorLib.workouts).toHaveLength(0);
  puts = [];
  const f = await mount(() => allScreen(editorLib));
  await f.pick("Hill Repeats");
  await f.click("Duplicate");
  expect(fields(puts)).toEqual([
    { id: "n1", name: "Hill Repeats (copy)", text: "-10m 60%\n-20m 90%" },
  ]);
  expect(editorLib.workouts).toHaveLength(0);
});

const SIGN_IN = "Sign in to save Workouts.";

it("2010-S1 Save to Workout Library says to sign in while sign-in never answers", async () => {
  authModule.resetAuthForTests?.(
    () => new Promise<AuthClient>(() => undefined),
  );
  const m = await mount(() => allScreen(editorLib));
  await m.pick("Recovery Spin");
  await m.click("Save to Workout Library");
  expect(m.text()).toContain(SIGN_IN);
  expect(m.text()).not.toContain('Saved "Recovery Spin" to Workout Library');
  expect(m.text()).not.toContain("This Workout is no longer available.");
  expect(m.text()).toContain("Save to Workout Library");
  expect(puts).toHaveLength(0);
  expect(editorLib.workouts).toHaveLength(0);
});

it("2010-S2 Duplicate says to sign in when the Rider is signed out", async () => {
  account = [HILL];
  authModule.resetAuthForTests?.(async () => ({ ...auth, user: () => null }));
  const m = await mount(() => allScreen(editorLib));
  await m.pick("Hill Repeats");
  await m.click("Duplicate");
  expect(m.text()).toContain(SIGN_IN);
  expect(m.text()).not.toContain('Duplicated as "Hill Repeats (copy)"');
  expect(m.text()).not.toContain("This Workout is no longer available.");
  expect(m.text()).toContain("Duplicate");
  expect(puts).toHaveLength(0);
  expect(editorLib.workouts).toHaveLength(0);
});

it("2010-S3 with accounts off both say to sign in and send nothing", async () => {
  account = [HILL];
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "");
  const m = await mount(() => allScreen(editorLib));
  await m.pick("Recovery Spin");
  await m.click("Save to Workout Library");
  expect(m.text()).toContain(SIGN_IN);
  expect(m.text()).not.toContain('Saved "Recovery Spin" to Workout Library');
  const f = await mount(() => allScreen(editorLib));
  await f.pick("Hill Repeats");
  await f.click("Duplicate");
  expect(f.text()).toContain(SIGN_IN);
  expect(f.text()).not.toContain('Duplicated as "Hill Repeats (copy)"');
  expect(f.text()).not.toContain("This Workout is no longer available.");
  expect(urls.filter((u) => u.startsWith("PUT"))).toHaveLength(0);
  expect(editorLib.workouts).toHaveLength(0);
});

it("1956-S4 Delete from the detail takes the Workout out of the account", async () => {
  account = [HILL];
  confirmWith(true);
  const m = await mount(() => allScreen(editorLib));
  await m.pick("Hill Repeats");
  await m.click("Delete");
  expect(deletes.map((d) => d.url)).toEqual(["/api/records-workouts?id=a1"]);
  expect(m.text()).toContain('Deleted "Hill Repeats"');
});

it("1956-S5 a refused delete shows its reason and offline Delete cannot be pressed", async () => {
  account = [HILL];
  refuse = true;
  confirmWith(true);
  const m = await mount(() => allScreen(editorLib));
  await m.pick("Hill Repeats");
  await m.click("Delete");
  expect(m.text()).toContain("Not yours.");
  expect(m.text()).not.toContain('Deleted "Hill Repeats"');
  await act(async () => onlineManager.setOnline(false));
  await settle();
  expect(m.isDisabled("Needs a connection to delete")).toBe(true);
  await m.click("Duplicate");
  expect(m.text()).toContain("Needs a connection to save");
  expect(puts).toHaveLength(0);
});

type EditView = { id?: string; isNew?: boolean };
const editorScreen = (lib: Library, view: EditView) => (
  <AccountWorkouts
    library={lib}
    ftp={200}
    onChange={noop}
    onRide={noop}
    onOpenSettings={noop}
    initialView={{ kind: "edit", isNew: false, ...view }}
    newId={() => "n1"}
  />
);
const DEVICE = { id: "d1", name: "Device Tempo", text: "-10m 80%" };

it("1960-S1 the editor lists only the account's Workouts", async () => {
  account = [HILL];
  const lib = await libraryWith([DEVICE]);
  const m = await mount(() => editorScreen(lib, {}));
  expect(m.text()).toContain("Hill Repeats");
  expect(m.text()).not.toContain("Device Tempo");
  const f = await mount(() => editorScreen(lib, { id: "d1" }));
  expect(f.text()).not.toContain("Device Tempo");
  expect(f.nameValue()).not.toBe("Device Tempo");
});

it("1960-S2 a new Workout and a copy are saved to the account only", async () => {
  account = [HILL];
  const m = await mount(() => editorScreen(editorLib, { isNew: true }));
  await m.click("Cancel");
  await m.typeText("-10m 60%");
  await m.setName("Fresh");
  await m.click("Save");
  expect(fields(puts)).toEqual([{ id: "n1", name: "Fresh", text: "-10m 60%" }]);
  expect(editorLib.workouts).toHaveLength(0);
  expect(m.current()).toBe("Fresh");
  puts = [];
  const f = await mount(() => editorScreen(editorLib, { id: "a1" }));
  await f.click("Duplicate");
  expect(fields(puts)).toEqual([
    { id: "n1", name: "Hill Repeats (copy)", text: HILL.text },
  ]);
  expect(editorLib.workouts).toHaveLength(0);
  expect(f.nameValue()).toBe("Hill Repeats (copy)");
  expect(f.text()).toContain('Duplicated as "Hill Repeats (copy)"');
});

it("1960-S3 an imported file is saved to the account only", async () => {
  account = [HILL];
  const m = await mount(() => editorScreen(editorLib, { id: "a1" }));
  await m.chooseFile("Sweet Spot.txt", "-20m 90%");
  expect(fields(puts)).toEqual([
    { id: "n1", name: "Sweet Spot", text: "-20m 90%" },
  ]);
  expect(editorLib.workouts).toHaveLength(0);
  expect(m.nameValue()).toBe("Sweet Spot");
  expect(m.text()).toContain('Imported "Sweet Spot"');
});

it("1960-S4 Delete takes the Workout out of the account and leaves the device", async () => {
  account = [HILL];
  const lib = await libraryWith([HILL]);
  confirmWith(true);
  const m = await mount(() => editorScreen(lib, { id: "a1" }));
  await m.click("Delete");
  expect(deletes.map((d) => d.url)).toEqual(["/api/records-workouts?id=a1"]);
  expect(m.text()).toContain('Deleted "Hill Repeats"');
  expect(lib.find("a1")?.name).toBe("Hill Repeats");
});

it("1960-S5 offline Duplicate needs a connection and lists no copy", async () => {
  account = [HILL];
  const m = await mount(() => editorScreen(editorLib, { id: "a1" }));
  await act(async () => onlineManager.setOnline(false));
  await settle();
  await m.click("Duplicate");
  expect(m.text()).toContain("Needs a connection to save");
  expect(m.text()).not.toContain("Hill Repeats (copy)");
  expect(m.nameValue()).toBe("Hill Repeats");
  expect(puts).toHaveLength(0);
  expect(editorLib.workouts).toHaveLength(0);
});

it("1963-S3 planning before the account's plans load plans nothing", async () => {
  account = [HILL];
  plansPending = true;
  const lib = await libraryWith([], 200);
  const m = await mount(() => allScreen(lib));
  await m.pick("Recovery Spin");
  await m.click("Plan");
  await m.click("Add to Calendar");
  expect(m.text()).toContain(
    "Your Planned Workouts have not loaded yet, so nothing was planned.",
  );
  expect(lib.plans).toEqual([]);
  expect(planPuts).toHaveLength(0);
});
