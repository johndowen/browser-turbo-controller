import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SyncPanel } from "./AccountScreen.js";
import { setSyncStatus } from "./syncStatus.js";

describe("Account sync panel", () => {
  it("shows each data type in every state, with Sync now", () => {
    expect(renderToStaticMarkup(<SyncPanel />)).toContain("Not synced yet");
    setSyncStatus("settings", { phase: "syncing" });
    setSyncStatus("workouts", {
      phase: "synced",
      lastSyncedAt: 1_700_000_000_000,
    });
    setSyncStatus("plans", {
      phase: "failed",
      error: "No connection to the server.",
    });
    const html = renderToStaticMarkup(<SyncPanel />);
    for (const label of ["Settings", "Workouts", "Plans", "Rides"])
      expect(html).toContain(label);
    expect(html).toContain("Syncing…");
    expect(html).toMatch(/Synced /);
    expect(html).toContain("Failed");
    expect(html).toContain("No connection to the server.");
    expect(html).toContain("Sync now");
    expect(html).toContain("Not synced yet");
  });
});
