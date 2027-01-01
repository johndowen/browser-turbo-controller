import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { Children, isValidElement, type ReactNode } from "react";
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
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const calendar = (who: string | null) =>
  renderToStaticMarkup(
    <AccountContext.Provider value={{ who, open: () => undefined }}>
      <CalendarView
        waiting={waitingRidesFrom(memoryRideFileStore())}
        commands={rideCommandsFrom(memoryRideFileStore())}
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
const firstChild = (el: unknown): { onClick: () => void } | null => {
  if (!isValidElement<{ children?: ReactNode }>(el)) return null;
  const [first] = Children.toArray(el.props.children);
  if (!isValidElement<{ onClick?: () => void }>(first)) return null;
  const { onClick } = first.props;
  return onClick ? { onClick } : null;
};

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
  });
  const button = firstChild(el);
  if (!button) throw new Error("no Sync button rendered");
  button.onClick();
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

it("2163-S1 Sync, Plan a Workout and the view choice sit in one More actions menu", () => {
  setSyncStatus("rides", { phase: "never" });
  const html = calendar("me");
  const header = html.slice(
    html.indexOf('<header class="screen-header">'),
    html.indexOf("</header>"),
  );
  expect(header).toContain('<details class="calendar-menu">');
  expect(header).toContain('<summary aria-label="More actions"');
  const panel = header.slice(
    header.indexOf("calendar-menu__panel"),
    header.indexOf("</details>"),
  );
  const sync = panel.indexOf(">Sync</button>");
  const plan = panel.indexOf(">Plan a Workout</button>");
  const view = panel.indexOf('aria-label="Calendar view"');
  expect(sync).toBeGreaterThan(-1);
  expect(plan).toBeGreaterThan(sync);
  expect(view).toBeGreaterThan(plan);
  expect(html.split('aria-label="Plan a Workout"').length).toBe(2);
  expect(html.split("calendar-sync-bar").length).toBe(
    header.split("calendar-sync-bar").length,
  );
  expect(html.split('aria-label="Calendar view"').length).toBe(2);
  const out = calendar(null);
  const outPanel = out.slice(
    out.indexOf("calendar-menu__panel"),
    out.indexOf("</details>"),
  );
  expect(outPanel).toContain(">Plan a Workout</button>");
  expect(outPanel).toContain('aria-label="Calendar view"');
  expect(out).not.toContain(">Sync</button>");
});

it("2189-S1 the More actions menu holds Upload FIT files… after Plan a Workout, before the view choice", () => {
  const html = calendar("me");
  const panel = html.slice(
    html.indexOf("calendar-menu__panel"),
    html.indexOf("</details>", html.indexOf("calendar-menu__panel")),
  );
  const piece =
    '>Plan a Workout</button><button type="button" class="btn">Upload FIT files…</button><input type="file" accept=".fit" multiple="" hidden=""/>';
  expect(panel).toContain(piece);
  expect(panel.indexOf('aria-label="Calendar view"')).toBeGreaterThan(
    panel.indexOf(piece),
  );
  expect(html).not.toContain("Import results for FIT files");
  expect(calendar(null)).toContain(">Upload FIT files…</button>");
});
