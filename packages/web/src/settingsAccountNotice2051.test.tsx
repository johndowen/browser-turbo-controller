import "fake-indexeddb/auto";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { IDBFactory } from "fake-indexeddb";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App.js";
import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";
import { SignInGate } from "./SignInGate.js";

class FakeNode {
  childNodes: FakeNode[] = [];
  options: FakeNode[] = [];
  selectedOptions: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, unknown> = { setProperty() {}, removeProperty() {} };
  nodeType = 1;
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
  focus() {}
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
  documentElement = Object.assign(new FakeNode("html"), { dataset: {} });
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

const isElement = (value: unknown): value is Element =>
  value instanceof FakeNode;

const installDom = () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    document: new FakeDocument(),
    window: globalThis,
    scrollTo() {},
    scrollY: 0,
    location: { search: "", hash: "", pathname: "/" },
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
    HTMLElement: class {},
    IS_REACT_ACT_ENVIRONMENT: true,
  });
};

const puts: unknown[] = [];
beforeEach(() => {
  installDom();
  Object.assign(globalThis, { indexedDB: new IDBFactory() });
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_test_2051");
  onlineManager.setOnline(true);
  puts.length = 0;
  vi.stubGlobal(
    "fetch",
    async (url: unknown, init?: { method?: string; body?: unknown }) => {
      if (String(url).includes("/api/records-settings")) {
        if (init?.method === "PUT") {
          puts.push(init.body);
          return new Response("{}", { status: 503 });
        }
        return new Response(
          JSON.stringify({ settings: [{ key: "ftp", value: 287, at: 1 }] }),
        );
      }
      return new Response(JSON.stringify({ rides: [], plans: [], days: [] }));
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  authModule.resetAuthForTests?.();
});

const signedIn: AuthClient = {
  user: () => ({ id: "u1", name: null, email: "a@b.c" }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const settle = async () => {
  for (let i = 0; i < 80; i++)
    await act(async () => {
      await new Promise((r) => setImmediate(r));
    });
};

const propsOf = (n: FakeNode): Record<string, (e: unknown) => void> => {
  const key = Object.keys(n).find((k) => k.startsWith("__reactProps$"));
  return key ? Reflect.get(n, key) : {};
};

const press = async (n: FakeNode | null) => {
  if (!n) throw new Error("nothing to press");
  await act(async () => {
    propsOf(n).onClick?.({ currentTarget: n });
  });
  await settle();
};

const button = (host: FakeNode, text: string) =>
  host.find((n) => n.nodeName === "button" && n.textContent.trim() === text);

const all = (host: FakeNode, pred: (n: FakeNode) => boolean) => {
  const out: FakeNode[] = [];
  host.find((n) => {
    if (pred(n)) out.push(n);
    return false;
  });
  return out;
};

const alerts = (host: FakeNode) =>
  all(host, (n) => n.nodeName === "p" && n.attrs.role === "alert").map(
    (n) => n.textContent,
  );

const retries = (host: FakeNode) =>
  all(host, (n) => n.nodeName === "button" && n.textContent === "Try again");

it("2051-S1 a failed Settings change shows on the Account screen with one Try again", async () => {
  authModule.resetAuthForTests?.(async () => signedIn);
  localStorage.setItem("browser-owner", "u1");
  localStorage.setItem("account-id", "u1");
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("no host");
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: {
              queries: { retry: false, queryFn: async () => ({}) },
            },
          })
        }
      >
        <MemoryRouter initialEntries={["/settings"]}>
          <SignInGate>
            <App />
          </SignInGate>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  await settle();
  const label = host.find(
    (n) => n.nodeName === "label" && n.textContent.startsWith("FTP"),
  );
  const input = label?.find((n) => n.nodeName === "input");
  if (!input) throw new Error("no FTP input");
  await act(async () => {
    propsOf(input).onChange?.({ target: { value: "290" } });
  });
  await act(async () => {
    propsOf(input).onBlur?.({ target: { value: "290" } });
  });
  await settle();
  await press(button(host, "Account"));
  expect(
    host.find(
      (n) => n.nodeName === "section" && n.attrs["aria-label"] === "Account",
    ),
  ).not.toBeNull();
  expect(alerts(host)).toEqual([
    "A Settings change was not saved: Could not save the setting.",
  ]);
  expect(retries(host)).toHaveLength(1);
  await press(button(host, "Back"));
  expect(retries(host)).toHaveLength(1);
  expect(puts).toHaveLength(1);
});
