import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarSync, calendarSyncState } from "./CalendarSync.js";
import { CalendarView } from "./CalendarView.js";
import { AccountContext } from "./ScreenHeader.js";
import {
  getSyncStatuses,
  registerSyncTrigger,
  setSyncStatus,
  syncNow,
} from "./syncStatus.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const calendar = (who: string | null) =>
  renderToStaticMarkup(
    <AccountContext.Provider value={{ who, open: () => undefined }}>
      <CalendarView
        rideFiles={memoryRideFileStore()}
        library={library}
        refreshKey={0}
        startingForm={null}
        onOpenSettings={() => undefined}
        onStartRide={() => undefined}
        narrow={false}
        today="2026-11-09"
        initialRides={[]}
      />
    </AccountContext.Provider>,
  );
const noop = () => undefined;

it("1039-S1 tapping Sync on the Calendar starts the app's sync", () => {
  const fresh: unknown[] = [];
  registerSyncTrigger("rides", (f) => {
    fresh.push(f);
    setSyncStatus("rides", { phase: "syncing" });
  });
  const html = calendar("me");
  expect(html).toContain(">Sync</button>");
  const el = CalendarSync({
    signedIn: true,
    state: calendarSyncState(getSyncStatuses()),
    onSync: syncNow,
  }) as ReactElement<{ children: ReactElement[] }>;
  const button = (
    Array.isArray(el.props.children) ? el.props.children[0] : el.props.children
  ) as ReactElement<{ onClick: () => void }>;
  button.props.onClick();
  expect(fresh).toEqual([true]);
  expect(calendar("me")).toContain("Syncing…");
});

it("1039-S2 reads Syncing… and is disabled while running, then Synced with time, or the reason", () => {
  const running = renderToStaticMarkup(
    <CalendarSync signedIn state={{ phase: "syncing" }} onSync={noop} />,
  );
  expect(running).toContain("Syncing…");
  expect(running).toContain("disabled");
  const done = renderToStaticMarkup(
    <CalendarSync
      signedIn
      state={{ phase: "synced", at: 1e12 }}
      onSync={noop}
    />,
  );
  expect(done).toMatch(/Synced \d/);
  const failed = renderToStaticMarkup(
    <CalendarSync
      signedIn
      state={{ phase: "failed", reason: "No connection to the server." }}
      onSync={noop}
    />,
  );
  expect(failed).toContain("No connection to the server.");
});

it("1039-S3 signed out Calendar shows no Sync button", () => {
  expect(calendar(null)).not.toContain(">Sync</button>");
  expect(calendar("me")).toContain("Sync");
});
