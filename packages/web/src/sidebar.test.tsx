import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Sidebar } from "./Sidebar.js";

const html = (current: "calendar") =>
  renderToStaticMarkup(
    <Sidebar current={current} onSelect={() => undefined} />,
  );

describe("rendered sidebar", () => {
  it("has the brand, group label, entries and footer", () => {
    const h = html("calendar");
    for (const t of [
      "Workout player",
      "Training",
      "Workouts",
      "Calendar",
      "Fitness",
      "Devices",
      "Settings",
      "Ready for your next ride.",
    ])
      expect(h).toContain(t);
    expect(h).toMatch(/<nav[^>]*aria-label="Main"/);
  });

  it("marks only the current screen and has no Help entry", () => {
    expect(html("calendar").match(/aria-current="page"/g)).toHaveLength(1);
    expect(html("calendar")).not.toMatch(/help/i);
  });

  it("disables every entry on the Ride screen, with none current", () => {
    const h = renderToStaticMarkup(
      <Sidebar current={null} disabled onSelect={() => undefined} />,
    );
    expect(h.match(/<button[^>]*disabled/g)).toHaveLength(5);
    expect(h).not.toContain("aria-current");
    expect(h).not.toContain("History");
  });

  it("shows only from the desktop breakpoint", () => {
    const css = readFileSync(new URL("./sidebar.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.sidebar\s*\{\s*display:\s*none/);
    expect(css).toMatch(
      /@media \(min-width: 1024px\)[\s\S]*\.bottom-menu\s*\{\s*display:\s*none/,
    );
  });
});

describe("collapsible sidebar", () => {
  it("is hidden when collapsed, with a Show navigation button, and has a Hide navigation button when open", () => {
    const collapsed = renderToStaticMarkup(
      <Sidebar
        current="calendar"
        collapsed
        onToggle={() => undefined}
        onSelect={() => undefined}
      />,
    );
    expect(collapsed).toMatch(/<aside[^>]*hidden/);
    expect(collapsed).toContain('aria-label="Show navigation"');
    const open = renderToStaticMarkup(
      <Sidebar
        current="calendar"
        onToggle={() => undefined}
        onSelect={() => undefined}
      />,
    );
    expect(open).not.toMatch(/<aside[^>]*hidden/);
    expect(open).toContain('aria-label="Hide navigation"');
  });

  it("is collapsed during a Ride until the Rider brings it back, and otherwise follows the remembered choice", async () => {
    const { sidebarCollapsed } = await import("./menu.js");
    const base = { preference: false, openedForRide: false };
    expect(sidebarCollapsed({ ...base, riding: true })).toBe(true);
    expect(
      sidebarCollapsed({ ...base, riding: true, openedForRide: true }),
    ).toBe(false);
    expect(sidebarCollapsed({ ...base, riding: false })).toBe(false);
    expect(sidebarCollapsed({ ...base, riding: false, preference: true })).toBe(
      true,
    );
  });
});
