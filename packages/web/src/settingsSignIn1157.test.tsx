import "fake-indexeddb/auto";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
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
    return (globalThis as Record<string, unknown>).document;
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

const installDom = () => {
  const doc = new FakeNode("#document") as FakeNode & Record<string, unknown>;
  doc.createElement = (n: string) => new FakeNode(n);
  doc.createElementNS = (_: string, n: string) => new FakeNode(n);
  doc.createTextNode = (t: string) => new FakeNode("#text", t);
  doc.createComment = (t: string) => new FakeNode("#comment", t);
  const g = globalThis as Record<string, unknown>;
  g.document = doc;
  g.window = globalThis;
  g.addEventListener = (t: string, f: () => void) =>
    void listeners.set(t, [...(listeners.get(t) ?? []), f]);
  g.removeEventListener = (t: string, f: () => void) =>
    void listeners.set(
      t,
      (listeners.get(t) ?? []).filter((x) => x !== f),
    );
  g.dispatchEvent = () => true;
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  g.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  g.HTMLIFrameElement = class {};
  doc.activeElement = null;
  doc.defaultView = globalThis;
  doc.body = new FakeNode("body");
  doc.documentElement = new FakeNode("html");
  g.IS_REACT_ACT_ENVIRONMENT = true;
  return doc;
};

const inputValues = (n: FakeNode): string[] => [
  ...(n.nodeName === "input"
    ? [String((n as unknown as { value?: string }).value ?? n.attrs.value)]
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
  const root = createRoot(host as unknown as Element);
  const show = () =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <AccountSettings
            library={library}
            rideFiles={null}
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
  for (let i = 0; i < 40; i++)
    await act(async () => {
      await Promise.resolve();
    });
  expect(inputValues(host)).toContain("287");
  expect(inputValues(host)).not.toContain("200");
});
