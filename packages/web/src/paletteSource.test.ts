import { readFileSync } from "node:fs";
import vm from "node:vm";
import { resolveTheme, THEME_CHOICES, type Theme } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { DARK, LIGHT } from "./dial.js";
import { META_COLOURS, THEME_STORAGE_KEY } from "./theme.js";

const read = (path: string): string =>
  readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("./tokens.css");
const html = read("../index.html");
const manifest = JSON.parse(read("../public/manifest.webmanifest")) as {
  theme_color: string;
  background_color: string;
};

function token(theme: Theme, name: string): string {
  const block =
    new RegExp(`:root\\[data-theme="${theme}"\\][^{]*\\{([^}]*)\\}`).exec(
      css,
    )?.[1] ?? "";
  const value = new RegExp(`--color-${name}:\\s*([^;]+);`).exec(block)?.[1];
  if (!value) throw new Error(`No ${theme} token ${name}`);
  return value.trim().toLowerCase();
}

describe("theme colours come from the design tokens", () => {
  it("page meta colours match each theme's background", () => {
    expect(META_COLOURS.dark).toBe(token("dark", "bg"));
    expect(META_COLOURS.light).toBe(token("light", "bg"));
  });
  it("the static meta tag in index.html matches the default (dark) background", () => {
    expect(/<meta name="theme-color" content="([^"]+)"/.exec(html)?.[1]).toBe(
      token("dark", "bg"),
    );
  });
  it("the manifest theme and background colours match the dark background", () => {
    expect(manifest.theme_color).toBe(token("dark", "bg"));
    expect(manifest.background_color).toBe(token("dark", "bg"));
  });
  it("the dial's dark and light text colours match the tokens", () => {
    expect(DARK).toBe(token("dark", "on-accent"));
    expect(LIGHT).toBe(token("light", "card"));
  });
});

describe("first-paint theme script agrees with the theme module", () => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];

  function firstPaint(
    stored: string | null,
    deviceIsDark: boolean,
  ): string | undefined {
    if (!script) throw new Error("No first-paint script");
    const documentElement = { dataset: {} as Record<string, string> };
    const keys: string[] = [];
    vm.runInNewContext(script, {
      localStorage: {
        getItem: (key: string) => {
          keys.push(key);
          return stored;
        },
      },
      window: { matchMedia: () => ({ matches: deviceIsDark }) },
      document: { documentElement },
    });
    expect(keys).toEqual([THEME_STORAGE_KEY]);
    return documentElement.dataset.theme;
  }

  it.each(
    THEME_CHOICES.flatMap((c) => [[c, true] as const, [c, false] as const]),
  )("choice %s, device dark=%s", (choice, dark) => {
    expect(firstPaint(choice, dark)).toBe(resolveTheme(choice, dark));
  });
  it("with nothing stored it follows the device like System", () => {
    expect(firstPaint(null, true)).toBe(resolveTheme("system", true));
    expect(firstPaint(null, false)).toBe(resolveTheme("system", false));
  });
});
