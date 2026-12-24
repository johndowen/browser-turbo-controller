import { describe, expect, it } from "vitest";
import { registerSyncRun, setSyncStatus, syncRidesNow } from "./syncStatus.js";

it("1928-S1 no Ride sync registered answers it has not started, whatever the status says", async () => {
  const reason = "Ride sync has not started on this device.";
  expect(await syncRidesNow(20)).toEqual({ ok: false, reason });
  setSyncStatus("settings", { phase: "synced", lastSyncedAt: 1, error: null });
  expect(await syncRidesNow(20)).toEqual({ ok: false, reason });
});

describe("waiting for the Rider's synced Rides before an import", () => {
  it("answers ok when the registered Ride sync ends well", async () => {
    registerSyncRun("rides", async () => ({ ok: true }));
    expect(await syncRidesNow()).toEqual({ ok: true });
  });

  it("answers the reason when the Ride sync fails", async () => {
    registerSyncRun("rides", async () => ({ ok: false, reason: "No." }));
    expect(await syncRidesNow()).toEqual({ ok: false, reason: "No." });
  });

  it("gives up after the timeout when nothing answers", async () => {
    registerSyncRun("rides", () => new Promise(() => undefined));
    expect((await syncRidesNow(20)).ok).toBe(false);
  });
});
