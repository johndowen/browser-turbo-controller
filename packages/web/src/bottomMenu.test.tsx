import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BottomMenu } from "./BottomMenu.js";
import { MENU_ITEMS } from "./menu.js";

const css = (name: string) =>
  readFileSync(new URL(name, import.meta.url), "utf8");
const html = renderToStaticMarkup(
  <BottomMenu current="calendar" onSelect={() => undefined} />,
);

describe("rendered bottom menu", () => {
  it("is a labelled nav of native buttons, so the keyboard can use it", () => {
    expect(html).toMatch(/^<nav[^>]*aria-label="Main"/);
    expect(html.match(/<button[^>]*type="button"/g)).toHaveLength(
      MENU_ITEMS.length,
    );
    for (const item of MENU_ITEMS) expect(html).toContain(item.label);
  });

  it("marks only the current screen", () => {
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it("caps its width to the one content-width value used by the content column", () => {
    expect(css("./bottomMenu.css")).toMatch(
      /width:\s*min\([^;]*var\(--content-width\)\)/,
    );
    expect(css("./tokens.css")).toMatch(
      /\.app-main\s*\{[^}]*max-width:\s*var\(--content-width\)/,
    );
    expect(css("./tokens.css").match(/--content-width:\s*\d+px/g)).toHaveLength(
      1,
    );
  });

  it("shares one menu clearance value", () => {
    expect(css("./tokens.css").match(/--menu-clearance:/g)).toHaveLength(1);
    expect(css("./tokens.css")).toMatch(
      /\.app-main\s*\{[^}]*var\(--menu-clearance\)/,
    );
  });

  it("keeps labels from shrinking under their text and does not change weight when active", () => {
    const bar = css("./bottomMenu.css");
    expect(bar).toMatch(
      /\.bottom-menu__item\s*\{[^}]*min-width:\s*min-content/,
    );
    expect(bar).not.toMatch(/\[aria-current="page"\]\s*\{[^}]*font-weight/);
  });

  it("measures its own height into the menu clearance", () => {
    expect(
      readFileSync(new URL("./BottomMenu.tsx", import.meta.url), "utf8"),
    ).toContain('"--menu-clearance"');
  });
});

describe("menu items", () => {
  it("has no History item", () => {
    expect(html).not.toContain("History");
  });
});
