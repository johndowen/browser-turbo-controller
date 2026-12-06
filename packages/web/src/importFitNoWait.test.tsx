import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (orig) => {
  const real = await orig<typeof import("react")>();
  return {
    ...real,
    useState: <T,>(v: T) => [v, () => undefined],
    useRef: () => ({ current: { value: "x", click: () => undefined } }),
  };
});

vi.mock("./signedIn.js", () => ({ isSignedIn: async () => true }));

const { ImportFit } = await import("./ImportFit.js");
const status = await import("./syncStatus.js");
const library = await Library.open(memoryLibraryStore(), () => "id");

type Node = { type?: unknown; props?: Record<string, unknown> };
const findInput = (n: unknown): Node | null => {
  if (!n || typeof n !== "object") return null;
  const node = n as Node;
  if (node.type === "input") return node;
  const kids = node.props?.children;
  for (const k of Array.isArray(kids) ? kids : [kids]) {
    const f = findInput(k);
    if (f) return f;
  }
  return null;
};

const runImport = async () => {
  const errors: string[] = [];
  let imported = 0;
  const el = ImportFit({
    rideFiles: memoryRideFileStore(),
    library,
    onImported: () => void imported++,
    onError: (m) => void errors.push(m),
  }) as ReactElement;
  const input = findInput(el);
  const file = { name: "a.fit", arrayBuffer: async () => new ArrayBuffer(0) };
  const onChange = input?.props?.onChange as (e: unknown) => void;
  onChange({ target: { files: [file] } });
  await vi.waitFor(() => expect(imported + errors.length).toBeGreaterThan(0));
  return { imported, errors };
};

afterEach(() => vi.restoreAllMocks());

describe("1002 importing a FIT file never waits on a sync of Rides", () => {
  it("1002-S1 an account that does not answer does not hold the import or show a synced Rides message", async () => {
    const waiting = vi
      .spyOn(status, "syncRidesNow")
      .mockImplementation(() => new Promise(() => undefined));
    const out = await runImport();
    expect(out.errors).toEqual([]);
    expect(out.imported).toBe(1);
    expect(waiting).not.toHaveBeenCalled();
  });

  it("1002-S2 the import starts no sync of Rides first and the sync after the import sends the Ride", async () => {
    const calls: string[] = [];
    vi.spyOn(status, "syncRidesNow").mockImplementation(async () => {
      calls.push("rides-first");
      return true;
    });
    status.registerSyncTrigger("rides", () => void calls.push("sync-after"));
    const out = await runImport();
    expect(out.imported).toBe(1);
    expect(calls).toEqual(["sync-after"]);
  });
});
