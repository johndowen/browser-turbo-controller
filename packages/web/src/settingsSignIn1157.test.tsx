import "fake-indexeddb/auto";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AccountSettings } from "./AccountSettings.js";
import type { AuthClient } from "./auth.js";
import { setSyncStatus } from "./syncStatus.js";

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

const inputValues = (n: FakeNode): string[] => [
  ...(n.nodeName === "input"
    ? [String(Reflect.get(n, "value") ?? n.attrs.value)]
    : []),
  ...n.childNodes.flatMap(inputValues),
];

it("1157-S1 signing in on the Settings screen shows the account's FTP at once", async () => {
  installDom();
  let signedIn = false;
  const auth: AuthClient = {
    user: () => (signedIn ? { id: "u", name: null, email: "a@b.c" } : null),
    signInWithGoogle: async () => {},
    sendEmailCode: async () => {},
    verifyEmailCode: async () => {
      signedIn = true;
    },
    signOut: async () => {},
    token: async () => (signedIn ? "tok" : null),
  };
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setFtp(200);
  const client = new QueryClient();
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  const show = () =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <AccountSettings
            library={library}
            commands={null}
            onChange={() => {}}
            onBack={() => {}}
            onRunSetup={() => {}}
            onDataChanged={() => {}}
            loadAccount={async () => auth}
          />
        </QueryClientProvider>,
      );
    });
  setSyncStatus("settings", { phase: "synced", lastSyncedAt: 1 });
  const fetched: string[] = [];
  globalThis.fetch = async (url) => {
    fetched.push(String(url));
    return new Response(
      JSON.stringify({ settings: [{ key: "ftp", value: 287, at: 1 }] }),
    );
  };
  await show();
  expect(inputValues(host)).toContain("200");
  await auth.verifyEmailCode("123456");
  await act(async () => {
    for (const f of listeners.get("focus") ?? []) f();
  });
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(inputValues(host)).toContain("287");
  });
  expect(inputValues(host)).not.toContain("200");
});

const reactProps = (n: FakeNode): Record<string, unknown> | undefined => {
  const k = Object.keys(n).find((x) => x.startsWith("__reactProps"));
  const v: unknown = k ? Reflect.get(n, k) : undefined;
  return typeof v === "object" && v !== null
    ? Object.fromEntries(Object.entries(v))
    : undefined;
};

it("1932-S4 two quick FTP changes send one PUT while the first is open", async () => {
  installDom();
  const auth: AuthClient = {
    user: () => ({ id: "u", name: null, email: "a@b.c" }),
    signInWithGoogle: async () => {},
    sendEmailCode: async () => {},
    verifyEmailCode: async () => {},
    signOut: async () => {},
    token: async () => "tok",
  };
  const library = await Library.open(memoryLibraryStore(), () => "id");
  await library.setFtp(200);
  const client = new QueryClient();
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  setSyncStatus("settings", { phase: "synced", lastSyncedAt: 1 });
  const puts: unknown[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "PUT") {
      puts.push(JSON.parse(String(init.body)));
      return new Promise<Response>(() => {});
    }
    return new Response(
      JSON.stringify({
        settings: [
          { key: "ftp", value: 287, at: 1 },
          { key: "wPrime", value: 20, at: 1 },
          { key: "thresholdHeartRate", value: 170, at: 1 },
          { key: "riderWeight", value: 70, at: 1 },
          { key: "birthYear", value: 1980, at: 1 },
        ],
      }),
    );
  };
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <AccountSettings
          library={library}
          commands={null}
          onChange={() => {}}
          onBack={() => {}}
          onRunSetup={() => {}}
          onDataChanged={() => {}}
          loadAccount={async () => auth}
        />
      </QueryClientProvider>,
    );
  });
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(inputValues(host)).toContain("287");
  });
  const box = () =>
    host.find(
      (n) =>
        n.nodeName === "input" &&
        String(Reflect.get(n, "value") ?? n.attrs.value) ===
          (puts.length ? "290" : "287"),
    );
  const first = box();
  const change = (v: string) => {
    const onChange = reactProps(first ?? host)?.onChange;
    if (typeof onChange !== "function") throw new Error("no onChange");
    const onBlur = reactProps(first ?? host)?.onBlur;
    if (typeof onBlur !== "function") throw new Error("no onBlur");
    return act(async () => {
      onChange({ target: { value: v } });
      onBlur({});
    });
  };
  await change("290");
  await act(async () => {});
  await change("295");
  await act(async () => {});
  expect(puts).toEqual([
    { settings: [{ key: "ftp", value: 290, at: expect.any(Number) }] },
  ]);
});

it("2014-S2 a failed FTP keeps its edit time when Weight is sent after it", async () => {
  installDom();
  const auth: AuthClient = {
    user: () => ({ id: "u", name: null, email: "a@b.c" }),
    signInWithGoogle: async () => {},
    sendEmailCode: async () => {},
    verifyEmailCode: async () => {},
    signOut: async () => {},
    token: async () => "tok",
  };
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const client = new QueryClient();
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  setSyncStatus("settings", { phase: "synced", lastSyncedAt: 1 });
  const puts: unknown[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "PUT") {
      puts.push(JSON.parse(String(init.body)));
      return puts.length === 1
        ? new Response("{}", { status: 503 })
        : new Response("{}", { status: 200 });
    }
    return new Response(
      JSON.stringify({
        settings: [
          { key: "ftp", value: 287, at: 1 },
          { key: "riderWeight", value: 70, at: 1 },
        ],
      }),
    );
  };
  const now = vi.spyOn(Date, "now");
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <AccountSettings
          library={library}
          commands={null}
          onChange={() => {}}
          onBack={() => {}}
          onRunSetup={() => {}}
          onDataChanged={() => {}}
          loadAccount={async () => auth}
        />
      </QueryClientProvider>,
    );
  });
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(inputValues(host)).toContain("287");
  });
  const change = async (shown: string, v: string, at: number) => {
    now.mockReturnValue(at);
    const box = host.find(
      (n) =>
        n.nodeName === "input" &&
        String(Reflect.get(n, "value") ?? n.attrs.value) === shown,
    );
    const onChange = reactProps(box ?? host)?.onChange;
    if (typeof onChange !== "function") throw new Error("no onChange");
    await act(async () => {
      onChange({ target: { value: v } });
    });
    const again = host.find(
      (n) =>
        n.nodeName === "input" &&
        String(Reflect.get(n, "value") ?? n.attrs.value) === v,
    );
    const onBlur = reactProps(again ?? host)?.onBlur;
    if (typeof onBlur !== "function") throw new Error("no onBlur");
    await act(async () => {
      onBlur({});
    });
    await act(async () => {});
    await act(async () => {});
    await act(async () => {});
  };
  await change("287", "290", 1000);
  await change("70", "71", 2000);
  now.mockRestore();
  expect(puts).toEqual([
    { settings: [{ key: "ftp", value: 290, at: 1000 }] },
    {
      settings: [
        { key: "ftp", value: 290, at: 1000 },
        { key: "riderWeight", value: 71, at: 2000 },
      ],
    },
  ]);
});
