import "fake-indexeddb/auto";
import {
  MutationObserver,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { libraryWithAccount } from "./accountSettings.js";
import type { AuthClient } from "./auth.js";
import { OnboardingDialog } from "./OnboardingDialog.js";
import { type AccountRider, RiderForm } from "./RiderForm.js";
import { SetupFlow } from "./SetupFlow.js";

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
  focus() {}
  querySelector() {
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

afterEach(() => onlineManager.setOnline(true));

type Handlers = Record<string, ((e: unknown) => void) | undefined>;
const isHandlers = (v: unknown): v is Handlers =>
  typeof v === "object" && v !== null;
const propsOf = (n: FakeNode): Handlers => {
  const key = Object.keys(n).find((k) => k.startsWith("__reactProps$"));
  const found: unknown = key ? Reflect.get(n, key) : {};
  return isHandlers(found) ? found : {};
};
const isElement = (value: unknown): value is Element =>
  value instanceof FakeNode;
const all = (n: FakeNode): FakeNode[] => [n, ...n.childNodes.flatMap(all)];

const auth: AuthClient = {
  user: () => ({ id: "u", name: null, email: "a@b.c" }),
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
  token: async () => "tok",
};

const open = async (
  setUp: boolean,
  held?: Parameters<typeof libraryWithAccount>[1],
) => {
  installDom();
  const puts: { key: string; value: unknown }[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "PUT") puts.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ settings: [] }));
  };
  const store = memoryLibraryStore();
  const device = await Library.open(store, () => "id");
  if (!setUp) await device.completeSetup({ ftp: "200" }, "2026-12-15");
  const library = held ? libraryWithAccount(device, held) : device;
  let done = 0;
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <SetupFlow
          library={library}
          onDone={() => void done++}
          loadAccount={async () => auth}
        />
      </QueryClientProvider>,
    );
  });
  const answer = async (values: string[]) => {
    const inputs = all(host).filter((n) => n.nodeName === "input");
    for (const [i, v] of values.entries())
      await act(async () => {
        propsOf(inputs[i] ?? host).onChange?.({ target: { value: v } });
      });
    const form = all(host).find((n) => n.nodeName === "form") ?? host;
    await act(async () => {
      propsOf(form).onSubmit?.({ preventDefault() {} });
    });
  };
  return { library, store, puts, host, answer, done: () => done };
};

it("1365-S1 Finish on first-run set-up sends each answer to the account", async () => {
  const s = await open(true);
  expect(s.library.needsSetup).toBe(true);
  await s.answer(["250"]);
  await s.answer(["72.5"]);
  await s.answer(["165"]);
  await s.answer(["40", "35", "2026-12-01"]);
  expect(s.puts.map(({ key, value }) => ({ key, value }))).toEqual([
    { key: "ftp", value: 250 },
    { key: "riderWeight", value: 72.5 },
    { key: "thresholdHeartRate", value: 165 },
    {
      key: "startingForm",
      value: { fitness: 40, fatigue: 35, asOf: "2026-12-01" },
    },
  ]);
  expect(s.library.ftp).toBe(null);
  expect(s.done()).toBe(1);
});

it("1365-S1 offline nothing is saved, set-up does not close and says it needs a connection", async () => {
  const s = await open(true);
  onlineManager.setOnline(false);
  await s.answer(["250"]);
  await s.answer([""]);
  await s.answer([""]);
  await s.answer(["", "", "2026-12-01"]);
  expect(s.puts).toEqual([]);
  expect(s.library.ftp).toBe(null);
  expect(s.done()).toBe(0);
  const text = all(s.host)
    .map((n) => (n.nodeType === 3 ? n.data : ""))
    .join("|");
  expect(text).toContain("Needs a connection to save");
});

it("1365-S2 running set-up again and finishing sends the changed FTP to the account", async () => {
  const s = await open(false);
  await s.answer(["260"]);
  await s.answer([""]);
  await s.answer([""]);
  await s.answer(["", "", "2026-12-15"]);
  expect(s.puts.map(({ key, value }) => ({ key, value }))).toEqual([
    { key: "ftp", value: 260 },
  ]);
});

it("1365-S4 the device profile is not written whatever the account does", async () => {
  const s = await open(true);
  globalThis.fetch = async () => new Response("no", { status: 500 });
  await s.answer(["250"]);
  await s.answer([""]);
  await s.answer([""]);
  await s.answer(["", "", "2026-12-01"]);
  expect(s.library.needsSetup).toBe(true);
  expect(s.library.ftp).toBe(null);
  expect(s.done()).toBe(0);
});

it("1365-S3 a Settings FTP change is still one PUT with key ftp, and offline says it needs a connection", async () => {
  const { saveSettingOptions } = await import("./accountSettings.js");
  const sent: { key: string; value: unknown }[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ settings: [] }));
  };
  const client = new QueryClient();
  const save = (value: number) =>
    new MutationObserver(
      client,
      saveSettingOptions(client, fetcher, "tok", () => 1_800_000_000_000),
    )
      .mutate({ key: "ftp", value })
      .then(
        () => "saved",
        (e: unknown) => (e instanceof Error ? e.message : String(e)),
      );
  expect(await save(300)).toBe("saved");
  expect(sent.map(({ key, value }) => ({ key, value }))).toEqual([
    { key: "ftp", value: 300 },
  ]);
  onlineManager.setOnline(false);
  expect(await save(310)).toBe("Needs a connection to save");
  expect(sent).toHaveLength(1);
});

const propValue = (n: FakeNode): unknown => {
  const props: object = propsOf(n);
  return Reflect.get(props, "value");
};

const openRiderForm = async (
  held?: Parameters<typeof libraryWithAccount>[1],
) => {
  installDom();
  const store = memoryLibraryStore();
  const device = await Library.open(store, () => "id");
  const library = held ? libraryWithAccount(device, held) : device;
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  const calls: { kind: string; changes: unknown }[] = [];
  const account = (extra: Partial<AccountRider> = {}): AccountRider => ({
    values: { ftp: 250 },
    saveNote: null,
    onSaveAll: (changes) => void calls.push({ kind: "onSaveAll", changes }),
    ...extra,
  });
  const render = async (a: AccountRider) => {
    await act(async () => {
      root.render(
        <RiderForm library={library} onChange={() => {}} account={a} />,
      );
    });
  };
  const input = (label: string) => {
    const field = all(host).find(
      (n) => n.nodeName === "label" && n.textContent.startsWith(label),
    );
    const found = field && all(field).find((n) => n.nodeName === "input");
    if (!found) throw new Error(`no ${label} input`);
    return found;
  };
  const fire = async (n: FakeNode, name: string, e: unknown) => {
    await act(async () => {
      propsOf(n)[name]?.(e);
    });
  };
  return { calls, account, render, input, fire, host, store, root, library };
};

it("1933-S1 FTP typed in two steps is saved once, when the box is left", async () => {
  const f = await openRiderForm();
  await f.render(f.account());
  await f.fire(f.input("FTP"), "onChange", { target: { value: "26" } });
  await f.fire(f.input("FTP"), "onChange", { target: { value: "260" } });
  expect(f.calls).toEqual([]);
  await f.fire(f.input("FTP"), "onBlur", {});
  expect(f.calls).toEqual([
    { kind: "onSaveAll", changes: [{ key: "ftp", value: 260 }] },
  ]);
  await f.fire(f.input("FTP"), "onBlur", {});
  expect(f.calls).toHaveLength(1);
});

it("1933-S2 Enter saves Weight and a radio saves at once", async () => {
  const f = await openRiderForm();
  await f.render(f.account());
  await f.fire(f.input("Weight"), "onChange", { target: { value: "71" } });
  await f.fire(f.input("Weight"), "onKeyDown", { key: "Enter" });
  const women = all(f.host).find(
    (n) => n.nodeName === "input" && propValue(n) === "women",
  );
  if (!women) throw new Error("no women radio");
  await f.fire(women, "onChange", { target: { value: "women" } });
  expect(f.calls).toEqual([
    { kind: "onSaveAll", changes: [{ key: "riderWeight", value: 71 }] },
    { kind: "onSaveAll", changes: [{ key: "compareWith", value: "women" }] },
  ]);
});

it("1933-S3 an unsaved FTP survives a refresh, says Not saved and is sent again on leaving", async () => {
  const f = await openRiderForm();
  await f.render(f.account());
  await f.fire(f.input("FTP"), "onChange", { target: { value: "260" } });
  await f.render(f.account({ values: { ftp: 250, riderWeight: 70 } }));
  expect(propValue(f.input("FTP"))).toBe("260");
  expect(propValue(f.input("Weight"))).toBe("70");
  await f.render(
    f.account({
      values: { ftp: 250, riderWeight: 70 },
      saveFailure: { message: "Could not save the setting.", retry: () => {} },
      unsaved: ["ftp"],
    }),
  );
  const marks = all(f.host).filter(
    (n) => n.nodeName === "p" && n.textContent === "Not saved",
  );
  expect(marks).toHaveLength(1);
  const ftp = f.input("FTP");
  let up: FakeNode | null = marks[0]?.parentNode ?? null;
  while (up && !(up.attrs.class ?? "").split(" ").includes("field"))
    up = up.parentNode;
  expect(up?.contains(ftp)).toBe(true);
  await f.fire(ftp, "onBlur", {});
  expect(f.calls).toEqual([
    { kind: "onSaveAll", changes: [{ key: "ftp", value: 260 }] },
  ]);
});

const savedMarks = (f: Awaited<ReturnType<typeof openRiderForm>>) =>
  all(f.host).filter((n) => n.nodeName === "p" && n.textContent === "Saved");

it("1970-S1 Saved shows only once the account has the change", async () => {
  const f = await openRiderForm();
  await f.render(f.account());
  await f.fire(f.input("FTP"), "onChange", { target: { value: "260" } });
  await f.fire(f.input("FTP"), "onBlur", {});
  await f.render(f.account({ unsaved: ["ftp"] }));
  expect(savedMarks(f)).toHaveLength(0);
  await f.render(f.account({ values: { ftp: 260 }, unsaved: [] }));
  expect(savedMarks(f)).toHaveLength(1);
});

it("1970-S2 a failed save says so, not Saved, until Try again works", async () => {
  const f = await openRiderForm();
  await f.render(f.account());
  await f.fire(f.input("FTP"), "onChange", { target: { value: "260" } });
  await f.fire(f.input("FTP"), "onBlur", {});
  await f.render(
    f.account({
      saveFailure: { message: "Could not save the setting.", retry: () => {} },
      unsaved: ["ftp"],
    }),
  );
  expect(savedMarks(f)).toHaveLength(0);
  expect(
    all(f.host).filter(
      (n) =>
        n.nodeName === "p" && n.textContent === "Could not save the setting.",
    ),
  ).toHaveLength(1);
  await f.render(
    f.account({ values: { ftp: 260 }, saveFailure: null, unsaved: [] }),
  );
  expect(savedMarks(f)).toHaveLength(1);
});

it("1985-S1 a Settings save goes to the account only, with the picked compare-with", async () => {
  const f = await openRiderForm({ ftp: 250, compareWith: "men" });
  const held = { ftp: 250, compareWith: "men" };
  await f.render(f.account({ values: held }));
  await f.fire(f.input("FTP"), "onChange", { target: { value: "260" } });
  await f.fire(f.input("FTP"), "onBlur", {});
  const women = all(f.host).find(
    (n) => n.nodeName === "input" && propValue(n) === "women",
  );
  if (!women) throw new Error("no women radio");
  await f.fire(women, "onChange", { target: { value: "women" } });
  expect(f.calls).toEqual([
    { kind: "onSaveAll", changes: [{ key: "ftp", value: 260 }] },
    { kind: "onSaveAll", changes: [{ key: "compareWith", value: "women" }] },
  ]);
  expect(await f.store.getProfile()).toBeNull();
});

it("1985-S2 finishing set-up sends to the account, marks welcomed and does not come back", async () => {
  const { initialOnboarding } = await import("./welcomeFlow.js");
  const s = await open(true, {});
  await s.answer(["250"]);
  await s.answer(["72.5"]);
  await s.answer(["165"]);
  await s.answer(["40", "35", "2026-12-01"]);
  expect(s.puts.map(({ key, value }) => ({ key, value }))).toEqual([
    { key: "ftp", value: 250 },
    { key: "riderWeight", value: 72.5 },
    { key: "thresholdHeartRate", value: 165 },
    {
      key: "startingForm",
      value: { fitness: 40, fatigue: 35, asOf: "2026-12-01" },
    },
  ]);
  expect(s.done()).toBe(1);
  expect(await s.store.getProfile()).toEqual({ ftp: null, welcomed: true });
  expect(initialOnboarding(await Library.open(s.store, () => "id"))).toBeNull();
});

it("1985-S3 running set-up again shows the account's weight and sends only the change", async () => {
  const s = await open(true, { ftp: 250, riderWeight: 68 });
  await s.answer(["250"]);
  const box = all(s.host).find((n) => n.nodeName === "input");
  expect(box ? propValue(box) : undefined).toBe("68");
  await s.answer(["70"]);
  await s.answer([""]);
  await s.answer(["", "", ""]);
  expect(s.puts.map(({ key, value }) => ({ key, value }))).toEqual([
    { key: "riderWeight", value: 70 },
  ]);
  expect(s.done()).toBe(1);
});

it("1985-S4 closing the Getting started popup sends to the account, not the device", async () => {
  installDom();
  globalThis.fetch = async () => new Response(JSON.stringify({ settings: [] }));
  const store = memoryLibraryStore();
  const library = await Library.open(store, () => "id");
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  let closed: () => void = () => {};
  const onClose = new Promise<void>((resolve) => {
    closed = resolve;
  });
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <OnboardingDialog
          library={library}
          step="setup"
          onSetUp={() => {}}
          onSignIn={() => {}}
          onBackToWelcome={() => {}}
          onSignedIn={() => {}}
          onClose={closed}
          onDone={() => {}}
        />
      </QueryClientProvider>,
    );
  });
  const ftp = all(host).find((n) => n.nodeName === "input");
  if (!ftp) throw new Error("no FTP input");
  await act(async () => {
    propsOf(ftp).onChange?.({ target: { value: "250" } });
  });
  const close = all(host).find(
    (n) => n.nodeName === "button" && n.textContent.includes("Close"),
  );
  if (!close) throw new Error("no Close button");
  await act(async () => {
    propsOf(close).onClick?.({});
    await onClose;
  });
  expect(await store.getProfile()).toBeNull();
});

it("2014-S1 after a failed FTP save, Weight sends only Weight", async () => {
  const f = await openRiderForm();
  await f.render(f.account());
  await f.fire(f.input("FTP"), "onChange", { target: { value: "260" } });
  await f.fire(f.input("FTP"), "onBlur", {});
  await f.render(
    f.account({
      values: { ftp: 260 },
      saveFailure: { message: "Could not save the setting.", retry: () => {} },
      unsaved: ["ftp"],
    }),
  );
  await f.fire(f.input("Weight"), "onChange", { target: { value: "71" } });
  await f.fire(f.input("Weight"), "onKeyDown", { key: "Enter" });
  expect(f.calls).toEqual([
    { kind: "onSaveAll", changes: [{ key: "ftp", value: 260 }] },
    { kind: "onSaveAll", changes: [{ key: "riderWeight", value: 71 }] },
  ]);
});

it("2014-S3 a newer account value shows after FTP was saved", async () => {
  const f = await openRiderForm();
  await f.render(f.account());
  await f.fire(f.input("FTP"), "onChange", { target: { value: "260" } });
  await f.fire(f.input("FTP"), "onBlur", {});
  await f.render(f.account({ values: { ftp: 300 } }));
  expect(propValue(f.input("FTP"))).toBe("300");
});

it("2015-S1 with no account FTP is applied once, when Enter is pressed", async () => {
  const f = await openRiderForm();
  let changes = 0;
  await act(async () => {
    f.root.render(
      <RiderForm library={f.library} onChange={() => (changes += 1)} />,
    );
  });
  await f.fire(f.input("FTP"), "onChange", { target: { value: "26" } });
  await f.fire(f.input("FTP"), "onChange", { target: { value: "260" } });
  expect(changes).toBe(0);
  expect(savedMarks(f)).toHaveLength(0);
  await f.fire(f.input("FTP"), "onKeyDown", { key: "Enter" });
  expect(changes).toBe(1);
  expect(savedMarks(f)).toHaveLength(1);
});

it("2015-S2 the Profile form has one save path, onSaveAll", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (n: string) => readFileSync(new URL(n, import.meta.url), "utf8");
  const form = read("./RiderForm.tsx");
  for (const word of ["together", "onSave(", "onSave:"])
    expect(form.includes(word)).toBe(false);
  expect(read("./AccountSettings.tsx").includes("onSave:")).toBe(false);
});

const MISSED = "The values you have entered could not be saved.";

const openClosing = async (
  loadAccount: () => Promise<AuthClient>,
  putStatus: { current: number },
) => {
  installDom();
  const puts: { key: string; value: unknown }[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "PUT") puts.push(JSON.parse(String(init.body)));
    return putStatus.current === 200
      ? new Response(JSON.stringify({ settings: [] }))
      : new Response("no", { status: putStatus.current });
  };
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const host = new FakeNode("div");
  if (!isElement(host)) throw new Error("host is not an element");
  const root = createRoot(host);
  let closed = 0;
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <OnboardingDialog
          library={library}
          step="setup"
          onSetUp={() => {}}
          onSignIn={() => {}}
          onBackToWelcome={() => {}}
          onSignedIn={() => {}}
          onClose={() => void closed++}
          onDone={() => {}}
          loadAccount={loadAccount}
        />
      </QueryClientProvider>,
    );
  });
  const ftp = all(host).find((n) => n.nodeName === "input");
  if (!ftp) throw new Error("no FTP input");
  await act(async () => {
    propsOf(ftp).onChange?.({ target: { value: "250" } });
  });
  const click = async (text: string) => {
    const b = all(host).find(
      (n) => n.nodeName === "button" && n.textContent === text,
    );
    if (!b) return false;
    await act(async () => {
      propsOf(b).onClick?.({});
    });
    return true;
  };
  const alerts = () =>
    all(host)
      .filter((n) => n.nodeName === "p" && n.attrs.role === "alert")
      .map((n) => n.textContent);
  const buttons = () =>
    all(host)
      .filter((n) => n.nodeName === "button")
      .map((n) => n.textContent);
  const ftpValue = () => propsOf(ftp).value;
  return { puts, click, alerts, buttons, ftpValue, closed: () => closed };
};

const ftp250 = [{ key: "ftp", value: 250 }];
const keyValue = (p: { key: string; value: unknown }[]) =>
  p.map(({ key, value }) => ({ key, value }));

it("2032-S1 Close with values that fail to save keeps set-up open and offers Try again", async () => {
  const s = await openClosing(async () => auth, { current: 500 });
  await s.click("Close");
  expect(s.closed()).toBe(0);
  expect(keyValue(s.puts)).toEqual(ftp250);
  expect(s.alerts()).toEqual([MISSED]);
  expect(s.buttons()).toContain("Try again");
  expect(s.buttons()).toContain("Close without saving");
  expect(s.ftpValue()).toBe("250");
});

it("2032-S2 Try again after the account answers closes set-up", async () => {
  const status = { current: 500 };
  const s = await openClosing(async () => auth, status);
  await s.click("Close");
  expect(s.closed()).toBe(0);
  status.current = 200;
  await s.click("Try again");
  expect(s.closed()).toBe(1);
  expect(keyValue(s.puts)).toEqual([...ftp250, ...ftp250]);
});

it("2032-S3 when the sign-in service is unreachable Close keeps set-up open until Close without saving", async () => {
  const s = await openClosing(
    async () => {
      throw new Error("unreachable");
    },
    { current: 200 },
  );
  await s.click("Close");
  expect(s.closed()).toBe(0);
  expect(s.puts).toEqual([]);
  expect(s.alerts()).toEqual([MISSED]);
  await s.click("Close without saving");
  expect(s.closed()).toBe(1);
  expect(s.puts).toEqual([]);
});

const startingBoxes = (f: Awaited<ReturnType<typeof openRiderForm>>) => ({
  fitness: propValue(f.input("Fitness")),
  fatigue: propValue(f.input("Fatigue")),
  asOf: propValue(f.input("As of")),
  marks: all(f.host).filter(
    (n) => n.nodeName === "p" && n.textContent === "Not saved",
  ),
});

it("2041-S1 unsaved starting values show and are marked Not saved", async () => {
  const f = await openRiderForm();
  await f.render(
    f.account({
      values: {
        ftp: 250,
        startingForm: { fitness: 45, fatigue: 30, asOf: "2026-01-01" },
      },
      saveFailure: { message: "Could not save the setting.", retry: () => {} },
      unsaved: ["startingForm"],
    }),
  );
  const b = startingBoxes(f);
  expect([b.fitness, b.fatigue, b.asOf]).toEqual(["45", "30", "2026-01-01"]);
  expect(b.marks).toHaveLength(3);
});

it("2041-S2 saved starting values show with no Not saved", async () => {
  const f = await openRiderForm();
  await f.render(
    f.account({
      values: {
        ftp: 250,
        startingForm: { fitness: 40, fatigue: 35, asOf: "2026-02-01" },
      },
    }),
  );
  const b = startingBoxes(f);
  expect([b.fitness, b.fatigue, b.asOf]).toEqual(["40", "35", "2026-02-01"]);
  expect(b.marks).toHaveLength(0);
});
