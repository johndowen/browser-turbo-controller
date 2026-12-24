import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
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
import { setSyncStatus } from "./syncStatus.js";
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

const _isChangeProps = (v: unknown): v is { onChange: (e: unknown) => void } =>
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
    const host = new FakeNode("div");
    if (!isElement(host)) throw new Error("host is not an element");
    const root = createRoot(host);
    setSyncStatus("settings", { phase: "synced", lastSyncedAt: 1 });
    await act(async () => {
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <SettingsScreen
            library={library}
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
    return { host };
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

describe("1484 Settings takes no Ride File store", () => {
  const read = (f: string) =>
    readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
  const propsOf = (n: FakeNode | null): Record<string, unknown> => {
    const k = Object.keys(n ?? {}).find((x) => x.startsWith("__reactProps"));
    return Reflect.get(n ?? {}, k ?? "") ?? {};
  };

  it("1484-S1 no Settings file names a Ride File store and App passes commands", () => {
    for (const f of [
      "SettingsScreen.tsx",
      "AccountSettings.tsx",
      "ImportFit.tsx",
      "SyncIntervals.tsx",
    ]) {
      const text = read(f);
      expect(text).not.toContain("rideFiles");
      expect(text).not.toContain("RideFileStore");
      expect(text).not.toContain("restoreBackup");
    }
    const app = read("App.tsx");
    const from = app.indexOf("<AccountSettings");
    const slice = app.slice(from, app.indexOf("/>", from));
    expect(slice).toContain("commands={rideCommands}");
    expect(slice).not.toContain("rideFiles=");
  });

  it("1484-S2 the SettingsScreen commands prop is required", () => {
    const text = read("SettingsScreen.tsx");
    expect(text).toContain("commands: RideCommands | null;");
    const at = text.indexOf("commands: RideCommands | null;");
    const props = text.slice(text.lastIndexOf("}: {", at), at + 400);
    expect(props).not.toContain("deviceCommands");
    expect(props).not.toContain("waiting");
    expect(text).not.toContain("deviceCommands");
  });

  async function mount(signedIn: boolean, commands: RideCommands | null) {
    const auth: AuthClient = {
      user: () =>
        signedIn ? { id: "u", name: null, email: "r@example.com" } : null,
      signInWithGoogle: async () => {},
      sendEmailCode: async () => {},
      verifyEmailCode: async () => {},
      signOut: async () => {},
      token: async () => (signedIn ? "t" : null),
    };
    installDom();
    onlineManager.setOnline(true);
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
    await act(async () => {});
    const restore = host.find(
      (n) => n.nodeName === "button" && n.textContent === "Restore",
    );
    return { host, library, restore };
  }

  it("1484-S3 Restore needs a signed-in Rider and commands", async () => {
    const restoreRides = vi.fn(async () => 0);
    const commands: RideCommands = {
      ...rideCommandsFrom(memoryRideFileStore()),
      restoreRides,
    };
    const out = await mount(false, commands);
    expect(propsOf(out.restore).disabled).toBe(true);
    const before = JSON.stringify(out.library.profileData);
    const text = await serialiseBackup({
      profile: out.library.profileData,
      workouts: [],
      plans: [],
      rideIds: [],
      readRide: async () => [],
    });
    const input = out.host.find((n) => n.attrs["aria-label"] === "Backup file");
    const onChange = propsOf(input).onChange;
    if (typeof onChange !== "function") throw new Error("no file input");
    await act(async () => {
      onChange({ target: { files: [{ text: async () => text }], value: "" } });
    });
    await act(async () => {});
    expect(JSON.stringify(out.library.profileData)).toBe(before);
    expect(restoreRides).toHaveBeenCalledTimes(0);
    const rider = await mount(true, commands);
    expect(propsOf(rider.restore).disabled).toBe(false);
    for (const signedIn of [true, false]) {
      const none = await mount(signedIn, null);
      expect(propsOf(none.restore).disabled).toBe(true);
    }
  });
});

type Sync = Awaited<ReturnType<NonNullable<RideCommands["syncIntervals"]>>>;

describe("1927 one import at a time", () => {
  const propsOf = (n: FakeNode | null): Record<string, unknown> => {
    const k = Object.keys(n ?? {}).find((x) => x.startsWith("__reactProps"));
    return Reflect.get(n ?? {}, k ?? "") ?? {};
  };
  it("1927-S3 Sync from intervals.icu answers busy while a day sync runs and syncs after it ends", async () => {
    const daySync = await import("./daySync.js");
    const { SyncIntervals } = await import("./SyncIntervals.js");
    const calls: unknown[][] = [];
    const commands: RideCommands = {
      ...rideCommandsFrom(memoryRideFileStore()),
      syncIntervals: async (...a) => {
        calls.push(a);
        return { ok: true, end: "complete", activities: [] };
      },
    };
    const library = await Library.open(memoryLibraryStore(), () => "id");
    await library.setFtp(250);
    await library.setIntervalsCredentials("i123", "key");
    installDom();
    const host = new FakeNode("div");
    if (!isElement(host)) throw new Error("host is not an element");
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <SyncIntervals
          commands={commands}
          library={library}
          onSynced={() => undefined}
          onOpenSettings={() => undefined}
        />,
      );
    });
    let asked: () => void = () => {};
    const askedP = new Promise<void>((r) => {
      asked = r;
    });
    let answer: (r: Sync) => void = () => {};
    const answerP = new Promise<Sync>((r) => {
      answer = r;
    });
    const slow = {
      name: "slow",
      connected: () => true,
      bring: () => {
        asked();
        return answerP;
      },
    };
    const day = daySync.syncDay(
      "2026-12-23",
      { commands, library, thresholds: { ftp: 250, thresholdHeartRate: null } },
      { services: [slow], devices: async () => ({ ok: true as const }) },
    );
    await askedP;
    const press = async () => {
      const button = host.find(
        (n) =>
          n.nodeName === "button" &&
          n.textContent === "Sync from intervals.icu",
      );
      const onClick = propsOf(button).onClick;
      if (typeof onClick !== "function") throw new Error("no sync button");
      await act(async () => {
        onClick();
      });
    };
    await press();
    expect(host.textContent).toContain(
      "Another sync is running. Try again when it ends.",
    );
    expect(calls).toHaveLength(0);
    answer({ ok: true, end: "complete", activities: [] });
    await day;
    await press();
    expect(calls).toHaveLength(1);
    expect(host.textContent).toContain(
      "Sync complete. No activities in that range.",
    );
    expect(host.textContent).not.toContain("Another sync is running.");
  });
});
