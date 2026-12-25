import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAccountSettings } from "./accountSettings.js";
import { useSettingsSaverState } from "./SettingsSaverProvider.js";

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

const isElement = (n: unknown): n is Element => n instanceof FakeNode;
const doc = new FakeDocument();
let root: Root | undefined;
beforeEach(() => {
  Object.assign(globalThis, {
    document: doc,
    window: globalThis,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    HTMLIFrameElement: class {},
    IS_REACT_ACT_ENVIRONMENT: true,
  });
});

type Open = { method: string; answer: (body: unknown) => void };

afterEach(() => {
  act(() => root?.unmount());
  vi.unstubAllGlobals();
});

const token = async () => "tok";
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

let saver: ReturnType<typeof useSettingsSaverState>["saver"] | undefined;
function Probe() {
  const values = useAccountSettings(token);
  saver = useSettingsSaverState(token).saver;
  return <p>{String(values?.ftp)}</p>;
}

function setup() {
  const open: Open[] = [];
  vi.stubGlobal(
    "fetch",
    (_url: string, init?: { method?: string }) =>
      new Promise<Response>((resolve) => {
        open.push({
          method: init?.method ?? "GET",
          answer: (body) =>
            resolve(
              new Response(JSON.stringify(body), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              }),
            ),
        });
      }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(["settings"], { ftp: 287 });
  const host = new FakeNode("div");
  const container: unknown = host;
  if (!isElement(container)) throw new Error("no host");
  root = createRoot(container);
  act(() => {
    root?.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  return {
    open,
    client,
    host,
    save: () => saver?.save([{ key: "ftp", value: 290 }], 1000),
  };
}

const old = { settings: [{ key: "ftp", value: 287, at: 1 }] };
const fresh = { settings: [{ key: "ftp", value: 290, at: 1000 }] };

async function until(open: Open[], n: number) {
  for (let i = 0; i < 50 && open.length < n; i++) await act(settle);
}

it("2043-S1 an older answer to a GET open during a save does not replace the saved value", async () => {
  const { open, client, host, save } = setup();
  await until(open, 1);
  act(() => save());
  await until(open, 2);
  expect(open[1]?.method).toBe("PUT");
  await act(async () => {
    open[1]?.answer(fresh);
    await settle();
  });
  await act(async () => {
    open[0]?.answer(old);
    await settle();
  });
  expect(client.getQueryData(["settings"])).toEqual({ ftp: 290 });
  expect(host.find((n) => n.nodeName === "p")?.textContent).toBe("290");
});

it("2043-S2 an older answer to a refetch open during a save does not replace the saved value", async () => {
  const { open, client, host, save } = setup();
  await until(open, 1);
  await act(async () => {
    open[0]?.answer(old);
    await settle();
  });
  act(() => save());
  await until(open, 2);
  act(() => {
    void client.invalidateQueries({ queryKey: ["settings"] });
  });
  await until(open, 3);
  expect(open[2]?.method).toBe("GET");
  await act(async () => {
    open[1]?.answer(fresh);
    await settle();
  });
  await act(async () => {
    open[2]?.answer(old);
    await settle();
  });
  expect(client.getQueryData(["settings"])).toEqual({ ftp: 290 });
  expect(host.find((n) => n.nodeName === "p")?.textContent).toBe("290");
});
