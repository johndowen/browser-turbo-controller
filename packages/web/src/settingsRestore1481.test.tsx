import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import type { RideFileStore } from "@turbo/core";
import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  serialiseBackup,
} from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { SettingsScreen } from "./SettingsScreen.js";
import { registerSyncTrigger, setSyncStatus } from "./syncStatus.js";
import { type RideCommands, rideCommandsFrom } from "./waitingRides.js";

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

const isChangeProps = (v: unknown): v is { onChange: (e: unknown) => void } =>
  typeof v === "object" &&
  v !== null &&
  "onChange" in v &&
  typeof v.onChange === "function";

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

describe("1481 Restore sends the backup's missing Rides to the account", () => {
  it("1481-S1 restoreRides adds only Rides neither held nor in the account, then syncs once", async () => {
    const store = memoryRideFileStore();
    store.file("old").append("o");
    store.file("a").append("a1");
    let calls = 0;
    registerSyncTrigger("rides", () => {
      calls++;
    });
    const commands = rideCommandsFrom(store);
    const got = await commands.restoreRides?.(
      [
        { id: "a", lines: ["x"] },
        { id: "b", lines: ["x", "y"] },
        { id: "c", lines: ["z"] },
      ],
      new Set(["c"]),
    );
    expect(got).toBe(0);
    expect([...(await store.ids())].sort()).toEqual(["a", "b", "old"]);
    expect(await store.read("old")).toEqual(["o"]);
    expect(await store.read("a")).toEqual(["a1"]);
    expect(await store.read("b")).toEqual(["x", "y"]);
    expect(await store.read("c")).toEqual([]);
    expect(calls).toBe(1);
  });

  async function setup(code: number) {
    installDom();
    onlineManager.setOnline(true);
    Object.assign(globalThis, { confirm: () => true });
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ids: ["k"], missing: [] }), {
        status: code,
      });
    let touched = 0;
    const touch = () => {
      touched++;
      throw new Error("device Ride File read");
    };
    const rideFiles: RideFileStore = { ids: touch, read: touch, file: touch };
    const restored: unknown[][] = [];
    const commands: RideCommands = {
      ...rideCommandsFrom(memoryRideFileStore()),
      restoreRides: async (...args) => {
        restored.push(args);
        return 0;
      },
    };
    const auth: AuthClient = {
      user: () => ({ id: "u", name: null, email: "r@example.com" }),
      signInWithGoogle: async () => {},
      sendEmailCode: async () => {},
      verifyEmailCode: async () => {},
      signOut: async () => {},
      token: async () => "t",
    };
    const library = await Library.open(memoryLibraryStore(), () => "id");
    const host = new FakeNode("div");
    if (!isElement(host)) throw new Error("host is not an element");
    const root = createRoot(host);
    setSyncStatus("settings", { phase: "synced", lastSyncedAt: 1 });
    await act(async () => {
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <SettingsScreen
            library={library}
            rideFiles={rideFiles}
            commands={commands}
            loadAccount={async () => auth}
            onChange={() => undefined}
            onBack={() => undefined}
            onRunSetup={() => undefined}
            onDataChanged={() => undefined}
          />
        </QueryClientProvider>,
      );
    });
    const text = await serialiseBackup({
      profile: library.profileData,
      workouts: [],
      plans: [],
      rideIds: ["a"],
      readRide: async () => ["x", "y"],
    });
    const input = host.find((n) => n.attrs["aria-label"] === "Backup file");
    const propsKey = Object.keys(input ?? {}).find((k) =>
      k.startsWith("__reactProps"),
    );
    const props = Reflect.get(input ?? {}, propsKey ?? "");
    if (!isChangeProps(props)) throw new Error("no change handler");
    await act(async () => {
      props.onChange({
        target: { files: [{ text: async () => text }], value: "" },
      });
    });
    const status = async (want: RegExp) => {
      await vi.waitFor(async () => {
        await act(async () => {});
        expect(host.textContent).toMatch(want);
      });
      return host.textContent;
    };
    return { restored, touched: () => touched, status };
  }

  it("1481-S2 Restore hands the backup's Rides and the account's ids to commands", async () => {
    const t = await setup(200);
    expect(
      await t.status(
        /Restored\. Backups never include your intervals\.icu key: enter it again under Connections\./,
      ),
    ).toBeTruthy();
    expect(t.restored).toHaveLength(1);
    expect(t.restored[0]?.[0]).toEqual([{ id: "a", lines: ["x", "y"] }]);
    const ids = t.restored[0]?.[1];
    expect(ids instanceof Set ? [...ids] : null).toEqual(["k"]);
    expect(t.touched()).toBe(0);
  });

  it("1481-S3 an unreadable account index restores nothing", async () => {
    const t = await setup(500);
    await t.status(
      /The account's Rides could not be read, so nothing was restored\./,
    );
    expect(t.restored).toHaveLength(0);
  });
});

describe("1483 Settings imports and syncs through commands", () => {
  const propsOf = (n: FakeNode | null): Record<string, unknown> => {
    const k = Object.keys(n ?? {}).find((x) => x.startsWith("__reactProps"));
    return Reflect.get(n ?? {}, k ?? "") ?? {};
  };
  async function mountSettings(library: Library, commands: RideCommands) {
    const auth: AuthClient = {
      user: () => null,
      signInWithGoogle: async () => {},
      sendEmailCode: async () => {},
      verifyEmailCode: async () => {},
      signOut: async () => {},
      token: async () => null,
    };
    installDom();
    onlineManager.setOnline(true);
    let touched = 0;
    const touch = () => {
      touched++;
      throw new Error("device Ride File read");
    };
    const rideFiles: RideFileStore = { ids: touch, read: touch, file: touch };
    const host = new FakeNode("div");
    if (!isElement(host)) throw new Error("host is not an element");
    const root = createRoot(host);
    setSyncStatus("settings", { phase: "synced", lastSyncedAt: 1 });
    await act(async () => {
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <SettingsScreen
            library={library}
            rideFiles={rideFiles}
            commands={commands}
            loadAccount={async () => auth}
            onChange={() => undefined}
            onBack={() => undefined}
            onRunSetup={() => undefined}
            onDataChanged={() => undefined}
          />
        </QueryClientProvider>,
      );
    });
    return { host, touched: () => touched };
  }
  const baseCommands = () => rideCommandsFrom(memoryRideFileStore());

  it("1483-S1 the Import FIT files input goes to commands.importFit and no Ride File is touched", async () => {
    const calls: unknown[][] = [];
    const commands: RideCommands = {
      ...baseCommands(),
      importFit: async (...a) => {
        calls.push(a);
        return [{ name: "a.fit", status: "imported" }];
      },
    };
    const library = await Library.open(memoryLibraryStore(), () => "id");
    const m = await mountSettings(library, commands);
    const input = m.host.find((n) => n.attrs.accept === ".fit");
    const onChange = propsOf(input).onChange;
    if (typeof onChange !== "function") throw new Error("no file input");
    await act(async () => {
      onChange({
        target: {
          files: [
            { name: "a.fit", arrayBuffer: async () => new ArrayBuffer(0) },
          ],
          value: "",
        },
      });
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(m.host.textContent).toContain("a.fit: Imported");
    });
    expect(calls).toHaveLength(1);
    const files = calls[0]?.[0];
    expect(Array.isArray(files) ? files.map((f) => f.name) : null).toEqual([
      "a.fit",
    ]);
    expect(calls[0]?.[1]).toEqual({ ftp: null, thresholdHeartRate: null });
    expect(m.touched()).toBe(0);
  });

  it("1483-S2 Sync from intervals.icu goes to commands.syncIntervals and no Ride File is touched", async () => {
    const calls: unknown[][] = [];
    const commands: RideCommands = {
      ...baseCommands(),
      syncIntervals: async (...a) => {
        calls.push(a);
        return { ok: true, end: "complete", activities: [] };
      },
    };
    const library = await Library.open(memoryLibraryStore(), () => "id");
    await library.setFtp(250);
    await library.setIntervalsCredentials("i123", "key");
    globalThis.fetch = async () => {
      throw new Error("no network");
    };
    const m = await mountSettings(library, commands);
    const button = m.host.find(
      (n) =>
        n.nodeName === "button" && n.textContent === "Sync from intervals.icu",
    );
    const onClick = propsOf(button).onClick;
    if (typeof onClick !== "function") throw new Error("no sync button");
    await act(async () => {
      onClick();
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(m.host.textContent).toContain(
        "Sync complete. No activities in that range.",
      );
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]).toEqual({ athleteId: "i123", apiKey: "key" });
    expect(calls[0]?.[3]).toMatchObject({ ftp: 250 });
    expect(m.touched()).toBe(0);
  });

  it("1483-S3 ImportFit and SyncIntervals take commands and name no Ride File store", () => {
    for (const f of ["ImportFit.tsx", "SyncIntervals.tsx"]) {
      const text = readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
      expect(text).not.toContain("rideFiles");
      expect(text).not.toContain("RideFileStore");
      expect(text).toContain("commands: RideCommands;");
    }
  });
});
