import { afterEach, describe, expect, it, vi } from "vitest";
import { indexedDbDeviceStore } from "./deviceStore.js";
import {
  BrowserStorageError,
  indexedDbLibraryStore,
  indexedDbRideFileStore,
  onStorageFailure,
  STORAGE_UNAVAILABLE_MESSAGE,
  shownError,
} from "./storage.js";

function failingOpen() {
  const open = vi.fn(() => {
    const req: { error: DOMException; onerror?: () => void } = {
      error: new DOMException("Unable to open cursor", "UnknownError"),
    };
    queueMicrotask(() => req.onerror?.());
    return req;
  });
  vi.stubGlobal("indexedDB", { open });
  return { open };
}

afterEach(() => vi.unstubAllGlobals());

describe("browser storage failure", () => {
  it("retries a failed open once, then gives a plain message with no raw browser text (open path)", async () => {
    const { open } = failingOpen();
    const seen = vi.fn();
    const stop = onStorageFailure(seen);
    const error = await indexedDbLibraryStore().catch((e: unknown) => e);
    stop();
    expect(open).toHaveBeenCalledTimes(2);
    expect(error).toBeInstanceOf(BrowserStorageError);
    expect(shownError(error)).toBe("");
    expect(error).toHaveProperty("message", STORAGE_UNAVAILABLE_MESSAGE);
    expect(STORAGE_UNAVAILABLE_MESSAGE).not.toContain("Unable to open cursor");
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("retries a failed read once and tells views to stay quiet (read path)", async () => {
    let opens = 0;
    const db = {
      transaction: () => {
        throw new DOMException("Unable to open cursor", "UnknownError");
      },
    };
    vi.stubGlobal("indexedDB", {
      open: () => {
        opens++;
        const req: { result: typeof db; onsuccess?: () => void } = {
          result: db,
        };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    });
    const store = await indexedDbRideFileStore(() => {});
    const error = await store.ids().catch((e: unknown) => e);
    expect(opens).toBe(2);
    expect(error).toBeInstanceOf(BrowserStorageError);
    expect(shownError(error)).toBe("");
    expect(shownError(new Error("other"))).toBe("other");
  });
});

describe("Sync from intervals.icu when storage fails", () => {
  it("reports it could not store the Rides, without the raw browser text", async () => {
    const { syncFailureMessage } = await import("./SyncIntervals.js");
    const text = syncFailureMessage(
      new BrowserStorageError(new Error("Unable to open cursor")),
    );
    expect(text).toContain("Could not store the Rides");
    expect(text).not.toContain("Unable to open cursor");
    expect(syncFailureMessage(new Error("boom"))).toBe("boom");
  });
});

const PLAIN =
  "Storage on this device could not open. Close other tabs of this app, then reload the page.";

describe("1814 plain storage message", () => {
  it("1814-S1 the device store open is tried twice, fails plainly and tells the listener once", async () => {
    const { open } = failingOpen();
    const seen = vi.fn();
    const stop = onStorageFailure(seen);
    const error = await indexedDbDeviceStore().catch((e: unknown) => e);
    stop();
    expect(open).toHaveBeenCalledTimes(2);
    expect(error).toHaveProperty("message", PLAIN);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("1814-S3 the Workout Library's storage fails with a message free of browser text", async () => {
    failingOpen();
    const error = await indexedDbLibraryStore().catch((e: unknown) => e);
    expect(error).toHaveProperty("message", PLAIN);
    expect(String(error instanceof Error ? error.message : "")).not.toContain(
      "Unable to open cursor",
    );
  });
});
