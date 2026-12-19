import { readFileSync } from "node:fs";
import {
  Library,
  listRides,
  memoryLibraryStore,
  memoryRideFileStore,
} from "@turbo/core";
import type { ComponentProps } from "react";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FitnessView } from "./FitnessView.js";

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
  lib = await Library.open(memoryLibraryStore(), () => "id");
  await lib.setFtp(276);
});
afterEach(() => {
  vi.useRealTimers();
});

const summaryOf = async () => {
  const m = memoryRideFileStore();
  for (const l of [
    JSON.stringify({
      type: "ride-start",
      ts: 1,
      name: "T",
      text: "",
      ftp: 276,
      steps: [],
      heartRateStrap: false,
    }),
    JSON.stringify({ type: "pedal", ts: 2 }),
    JSON.stringify({
      type: "sample",
      ts: 1000,
      power: 200,
      heartRate: null,
      cadence: null,
      target: 0,
      adjustment: 0,
    }),
    JSON.stringify({ type: "finish", ts: 3000 }),
  ])
    m.file("t").append(l);
  const [first] = await listRides(m);
  if (!first) throw new Error("no Ride");
  return first;
};

describe("1543 Fitness never downloads a Ride File from the account", () => {
  it("1543-S1 an account Ride is never sent to download, only waiting Rides are read", async () => {
    const base = await summaryOf();
    const one = { ...base, id: "ride-1" };
    const two = { ...base, id: "ride-2" };
    const downloads: string[] = [];
    const linesCalls: string[] = [];
    const waiting = {
      list: async () => [one, two],
      lines: async (id: string) => {
        linesCalls.push(id);
        return null;
      },
    };
    const downloadRide = async (id: string) => {
      downloads.push(id);
      return null;
    };
    const props: ComponentProps<typeof FitnessView> = {
      library: lib,
      waiting,
      refreshKey: 0,
      startingForm: null,
      onStartRide: () => undefined,
      signedIn: true,
      accountRides: [one],
    };
    const extra = { ...props, downloadRide };
    await mount(<FitnessView {...extra} />);
    expect(downloads).toEqual([]);
    expect(linesCalls).toContain("ride-2");
    expect(linesCalls).not.toContain("ride-1");
  });

  it("1543-S2 neither Fitness file mentions downloadRide or fetchStoredRide", () => {
    const read = (f: string) =>
      readFileSync(new URL(f, import.meta.url), "utf8");
    expect(read("./FitnessView.tsx")).not.toContain("downloadRide");
    expect(read("./AccountFitness.tsx")).not.toContain("downloadRide");
    expect(read("./AccountFitness.tsx")).not.toContain("fetchStoredRide");
  });
});
