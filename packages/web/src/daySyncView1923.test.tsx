import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { type DaySyncState, DaySyncView } from "./DayMenu.js";

const view = (state: DaySyncState) =>
  renderToStaticMarkup(
    <DaySyncView
      label="Wed 23 Dec"
      state={state}
      onSync={() => undefined}
      onOpenConnections={() => undefined}
    />,
  );
const src = (f: string) => readFileSync(join(import.meta.dirname, f), "utf8");

it("1923-S2 running disables the button and says so; idle does not; busy says another sync", () => {
  const running = view({ phase: "running" });
  expect(running).toMatch(/<button[^>]*disabled=""[^>]*>Sync this day</);
  expect(running).toContain('aria-busy="true"');
  expect(running).toContain('<p role="status">Syncing this day…</p>');
  const idle = view({ phase: "idle" });
  expect(idle).toMatch(/<button(?![^>]*disabled)[^>]*>Sync this day</);
  expect(idle).not.toContain('role="status"');
  expect(view({ phase: "busy" })).toContain(
    '<p role="status">Another sync is running. Try again when it ends.</p>',
  );
});

it("1923-S3 done lists one line per source, and none connected offers Open Connections", () => {
  const a = view({
    phase: "done",
    connected: 1,
    lines: [
      { source: "Your devices", text: "Synced.", failed: false },
      {
        source: "intervals.icu",
        text: "Could not reach intervals.icu.",
        failed: true,
      },
    ],
  });
  expect(a).toContain(
    '<ul aria-label="Sync results for Wed 23 Dec"><li><b>Your devices</b>: Synced.</li><li role="alert"><b>intervals.icu</b>: Could not reach intervals.icu.</li></ul>',
  );
  expect(a).not.toContain("Open Connections");
  const b = view({
    phase: "done",
    connected: 0,
    lines: [{ source: "Your devices", text: "Synced.", failed: false }],
  });
  expect(b).toContain(
    "No service is connected, so only your devices were synced.",
  );
  expect(b).toMatch(/<button[^>]*>Open Connections<\/button>/);
});

it("1923-S4 the menu wires syncDay, the FTP question and Connections", () => {
  const menu = src("DayMenu.tsx");
  expect(menu).toContain("syncDay(");
  expect(menu).toContain("askFtpFirst(");
  expect(menu).toMatch(/createPortal\(\s*<NoFtpDialog/);
  expect(src("SyncIntervals.tsx")).toContain("export function NoFtpDialog");
  expect(src("App.tsx")).toContain("setOpenConnections(true)");
});

it("1923-S5 a done day sync refreshes the Calendar as an import does", () => {
  expect(
    src("DayMenu.tsx").split("onImported()").length - 1,
  ).toBeGreaterThanOrEqual(2);
});

it("1927-S4 busy says another sync is running, not another day", () => {
  const busy = view({ phase: "busy" });
  expect(busy).toContain(
    '<p role="status">Another sync is running. Try again when it ends.</p>',
  );
  expect(busy).not.toContain("Another day is syncing");
});

it("2113-S4 the day menu panel wraps long text and both menus share useDismiss", () => {
  const css = src("calendar.css");
  const panel = css.slice(css.indexOf(".day-menu__panel {"));
  const rule = panel.slice(0, panel.indexOf("}"));
  expect(rule).not.toContain("min-width: max-content");
  expect(rule).toContain("overflow-wrap: anywhere");
  expect(src("useDismiss.ts")).toContain("export function useDismiss");
  expect(src("DayMenu.tsx")).toContain("useDismiss(");
  expect(src("RideMenu.tsx")).toContain("useDismiss(");
  expect(src("RideMenu.tsx")).not.toContain('addEventListener("pointerdown"');
});

it("2115-S1 on a phone the day menu panel sits in the week flow, not floating past it", () => {
  const css = src("calendar.css");
  const media = css.slice(
    css.indexOf("@media (max-width: 800px) {\n  .day-menu {"),
  );
  expect(css).toContain("@media (max-width: 800px) {\n  .day-menu {");
  const panel = media.slice(media.indexOf(".day-menu__panel {"));
  const rule = panel.slice(0, panel.indexOf("}"));
  expect(rule).toContain("position: static");
  expect(rule).toContain("max-width: 100%");
});

it("2115-S2 the no-FTP question does not let a click outside close the day menu", () => {
  expect(src("DayMenu.tsx")).toContain("useDismiss(open && !asking, [details]");
});
