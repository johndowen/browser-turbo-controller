import "fake-indexeddb/auto";
import type { Clerk } from "@clerk/clerk-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountSettings } from "./AccountSettings.js";
import type { AuthClient } from "./auth.js";
import * as authModule from "./auth.js";
import { loadClerkAuth } from "./clerkAuth.js";
import { runner } from "./syncRunner.js";

const reset = (loader?: () => Promise<AuthClient>) =>
  authModule.resetAuthForTests?.(loader);

class FakeNode {
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, string> = {};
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

const isElement = (value: unknown): value is Element =>
  value instanceof FakeNode;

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

const client = (active = true): AuthClient => ({
  user: () => (active ? { id: "u", name: null, email: "a@b.c" } : null),
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
  token: async () => (active ? "tok" : null),
});

const counting = (failFirst = false) => {
  const state = { built: 0 };
  const loader = async () => {
    state.built++;
    if (failFirst && state.built === 1) throw new Error("offline");
    return client();
  };
  return { state, loader };
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  reset();
});

describe("1180 one shared sign-in client", () => {
  beforeEach(() => reset());

  it("1180-S1 five loadAuth calls build once and return the same client", async () => {
    const { state, loader } = counting();
    reset(loader);
    const got = [];
    for (let i = 0; i < 5; i++)
      got.push(await authModule.loadAuth().catch(() => undefined));
    expect(state.built).toBe(1);
    expect(new Set(got).size).toBe(1);
  });

  it("1180-S2 two calls before the first resolves share one client", async () => {
    const { state, loader } = counting();
    reset(loader);
    const [a, b] = await Promise.all([
      authModule.loadAuth().catch(() => undefined),
      authModule.loadAuth().catch(() => undefined),
    ]);
    expect(state.built).toBe(1);
    expect(a).toBe(b);
  });

  it("1180-S3 the default loader returns the same client each time", async () => {
    vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_test_e2e");
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => (k === "fake-auth" ? "1" : null),
    });
    reset();
    const a = await authModule.loadAuth();
    const b = await authModule.loadAuth();
    const c = await authModule.loadAuth();
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it("1180-S4 a failed build is never cached", async () => {
    const { state, loader } = counting(true);
    reset(loader);
    await expect(authModule.loadAuth()).rejects.toThrow("offline");
    const second = await authModule.loadAuth();
    expect(state.built).toBe(2);
    expect(second.user()?.id).toBe("u");
  });

  it("1180-S5 AccountSettings focus and sync triggers build once in total", async () => {
    installDom();
    vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", "pk_live_x");
    const { state, loader } = counting();
    reset(loader);
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ settings: [] }));
    const library = await Library.open(memoryLibraryStore(), () => "id");
    const host = new FakeNode("div");
    if (!isElement(host)) throw new Error("host is not an element");
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <AccountSettings
            library={library}
            rideFiles={null}
            onChange={() => {}}
            onBack={() => {}}
            onRunSetup={() => {}}
            onDataChanged={() => {}}
          />
        </QueryClientProvider>,
      );
    });
    for (let i = 0; i < 5; i++)
      await act(async () => {
        for (const f of listeners.get("focus") ?? []) f();
      });
    const trigger = runner(
      { onApplied: () => {}, enabled: () => true },
      {
        kind: "settings",
        sync: { sync: async () => true, retryInMs: 1 },
        server: () => ({}),
      },
    );
    await act(async () => {
      trigger();
      trigger(true);
    });
    for (let i = 0; i < 20; i++)
      await act(async () => {
        await Promise.resolve();
      });
    expect(state.built).toBe(1);
  });
});

const isClerk = (value: unknown): value is Clerk => true;
const asClerk = (value: unknown): Clerk => {
  if (!isClerk(value)) throw new Error("not a clerk");
  return value;
};

const made = () => {
  const state = { built: 0 };
  const make = (_key: string) => {
    state.built++;
    const clerk = {
      load: async () => {},
      user: { id: "u1", fullName: null, primaryEmailAddress: null },
      session: { status: "pending" },
    };
    return clerk;
  };
  return { state, make };
};

describe("1180 loadClerkAuth stays uncached", () => {
  it("1180-S6 a non-active session or no user gives no Rider", async () => {
    vi.stubGlobal("window", { location: { href: "https://app.test/" } });
    const pending = made();
    const a = await loadClerkAuth("k", () => asClerk(pending.make("k")));
    expect(a.user()).toBeNull();
    const noUser = {
      load: async () => {},
      user: null,
      session: { status: "active" },
    };
    const b = await loadClerkAuth("k", () => asClerk(noUser));
    expect(b.user()).toBeNull();
  });

  it("1180-S7 two make functions each build their own client", async () => {
    vi.stubGlobal("window", { location: { href: "https://app.test/" } });
    const one = made();
    const two = made();
    const a = await loadClerkAuth("k", () => asClerk(one.make("k")));
    const b = await loadClerkAuth("k", () => asClerk(two.make("k")));
    expect([one.state.built, two.state.built]).toEqual([1, 1]);
    expect(a).not.toBe(b);
  });
});
