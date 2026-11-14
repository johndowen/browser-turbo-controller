import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Sidebar } from "./Sidebar.js";

const html = (current: "calendar" | "help") =>
  renderToStaticMarkup(
    <Sidebar
      current={current}
      onSelect={() => undefined}
      onHelp={() => undefined}
    />,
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
      "Help &amp; support",
      "Ready for your next ride.",
    ])
      expect(h).toContain(t);
    expect(h).toMatch(/<nav[^>]*aria-label="Main"/);
  });

  it("marks only the current screen, and Help when Help is open", () => {
    expect(html("calendar").match(/aria-current="page"/g)).toHaveLength(1);
    expect(html("help")).toMatch(
      /aria-current="page"[^>]*><svg[\s\S]*?Help &amp; support/,
    );
  });

  it("disables every entry on the Ride screen, with none current", () => {
    const h = renderToStaticMarkup(
      <Sidebar
        current={null}
        disabled
        onSelect={() => undefined}
        onHelp={() => undefined}
      />,
    );
    expect(h.match(/<button[^>]*disabled/g)).toHaveLength(6);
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
