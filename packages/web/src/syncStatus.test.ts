import { describe, expect, it } from "vitest";
import {
  registerSyncTrigger,
  setSyncStatus,
  syncRidesNow,
} from "./syncStatus.js";

const finish = (phase: "synced" | "failed") => () => {
  setSyncStatus("rides", { phase: "syncing" });
  setTimeout(() => setSyncStatus("rides", { phase }), 0);
};

describe("waiting for the Rider's synced Rides before an import", () => {
  it("resolves true only after both Ride syncs have finished", async () => {
    registerSyncTrigger("rides", finish("synced"));
    let importedDone = false;
    registerSyncTrigger("imported", () => {
      setSyncStatus("imported", { phase: "syncing" });
      setTimeout(() => {
        importedDone = true;
        setSyncStatus("imported", { phase: "synced" });
      }, 5);
    });
    expect(await syncRidesNow()).toBe(true);
    expect(importedDone).toBe(true);
  });

  it("reports that the Rides could not be got when a sync fails", async () => {
    registerSyncTrigger("rides", finish("failed"));
    registerSyncTrigger("imported", () => {
      setSyncStatus("imported", { phase: "synced" });
    });
    expect(await syncRidesNow()).toBe(false);
  });

  it("gives up after the timeout when nothing answers", async () => {
    registerSyncTrigger("rides", () => undefined);
    registerSyncTrigger("imported", () => undefined);
    expect(await syncRidesNow(20)).toBe(false);
  });
});
