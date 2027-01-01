// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
import { readdirSync, readFileSync } from "node:fs";
import { resolveTheme, type ThemeChoice, ZONES } from "@turbo/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contrastRatio, onZoneColour } from "./dial.js";
import { applyTheme, META_COLOURS, THEME_STORAGE_KEY } from "./theme.js";

const dir = new URL("./", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, dir), "utf8");
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "");
const cssFiles = readdirSync(dir).filter((f) => f.endsWith(".css"));

describe("theme choice", () => {
  type Listener = (e: { matches: boolean }) => void;
  let stored: Record<string, string>;
  let deviceIsDark: boolean;
  let listeners: Set<Listener>;
  let root: { dataset: Record<string, string> };
  let metaContent: string | null;

  beforeEach(() => {
    stored = {};
    deviceIsDark = true;
    listeners = new Set();
    root = { dataset: {} };
    metaContent = null;
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored[k] ?? null,
      setItem: (k: string, v: string) => void (stored[k] = v),
    });
    vi.stubGlobal("window", {
      matchMedia: () => ({
        get matches() {
          return deviceIsDark;
        },
        addEventListener: (_: string, l: Listener) => listeners.add(l),
        removeEventListener: (_: string, l: Listener) => listeners.delete(l),
      }),
    });
    vi.stubGlobal("document", {
      documentElement: root,
      querySelector: () => ({
        setAttribute: (_: string, v: string) => void (metaContent = v),
      }),
    });
  });
  afterEach(() => {
    applyTheme("dark");
    vi.unstubAllGlobals();
  });

  function deviceChanges(isDark: boolean): void {
    deviceIsDark = isDark;
    for (const l of [...listeners]) l({ matches: isDark });
  }

  it("persists each choice for the next first paint", () => {
    for (const choice of [
      "dark",
      "light",
      "system",
    ] as const satisfies readonly ThemeChoice[]) {
      applyTheme(choice);
      expect(stored[THEME_STORAGE_KEY]).toBe(choice);
    }
  });

  it("shows a fixed choice whatever the device says", () => {
    applyTheme("light");
    expect(root.dataset.theme).toBe("light");
    deviceChanges(true);
    expect(root.dataset.theme).toBe("light");
  });

  it("follows a system change while System is chosen, and the browser colour with it", () => {
    applyTheme("system");
    expect(root.dataset.theme).toBe(resolveTheme("system", true));
    deviceChanges(false);
    expect(root.dataset.theme).toBe("light");
    expect(metaContent).toBe(META_COLOURS.light);
    deviceChanges(true);
    expect(root.dataset.theme).toBe("dark");
    expect(metaContent).toBe(META_COLOURS.dark);
  });

  it("stops following the device once a fixed choice replaces System", () => {
    applyTheme("system");
    applyTheme("dark");
    expect(listeners.size).toBe(0);
    deviceChanges(false);
    expect(root.dataset.theme).toBe("dark");
  });
});

describe("reduced motion", () => {
  it("turns off every animation and transition", () => {
    const block =
      /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?\})\s*\}/.exec(
        strip(read("motion.css")),
      )?.[1] ?? "";
    expect(block).toMatch(/animation:\s*none\s*!important/);
    expect(block).toMatch(/transition:\s*none\s*!important/);
    expect(block).toMatch(/\*\s*,\s*\*::before\s*,\s*\*::after/);
  });

  it("is not undone by any later rule outside the reduced-motion block", () => {
    for (const f of cssFiles.filter((n) => n !== "motion.css")) {
      expect(strip(read(f)), f).not.toMatch(
        /(animation|transition)[^;{}]*!important/,
      );
    }
  });
});

describe("Zone colours and Zone pill contrast", () => {
  const css = read("tokens.css");
  const token = (theme: string, name: string): string => {
    const block =
      new RegExp(`:root\\[data-theme="${theme}"\\][^{]*\\{([^}]*)\\}`).exec(
        css,
      )?.[1] ?? "";
    const v = new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6});`, "i").exec(
      block,
    )?.[1];
    if (!v) throw new Error(`No ${theme} ${name}`);
    return v;
  };

  const zoneColour = (theme: string, colourVar: string): string =>
    token(theme, /^var\(--color-(.+)\)$/.exec(colourVar)?.[1] ?? "none");
  const zoneIds = ZONES.map((z) => [z.id, z.colour] as const);

  describe.each(["dark", "light"])("%s", (theme) => {
    for (const surface of ["card", "track", "bg"]) {
      it.each(zoneIds.filter(([id]) => !(theme === "light" && id === "Z4")))(
        `%s colour is visible on the ${surface} (3:1)`,
        (_id, colourVar) => {
          expect(
            contrastRatio(zoneColour(theme, colourVar), token(theme, surface)),
          ).toBeGreaterThanOrEqual(3);
        },
      );
    }
  });

  describe.each(["dark", "light"])("%s pill", (theme) => {
    it.each(zoneIds)(
      "%s pill text is readable on its Zone colour (4.5:1)",
      (_id, colourVar) => {
        const colour = zoneColour(theme, colourVar);
        expect(
          contrastRatio(onZoneColour(colour), colour),
        ).toBeGreaterThanOrEqual(4.5);
      },
    );
  });
});

const LIBRARY_CLASSES = new Set(["u-legend", "maplibregl-ctrl-group"]);

describe("style rules", () => {
  const sources = readdirSync(dir)
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map(read)
    .join("\n");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

  it("has no class selector that no screen uses", () => {
    const unused: string[] = [];
    for (const f of cssFiles) {
      const names = new Set(
        [
          ...strip(read(f))
            .replace(/\{[^{}]*\}/g, "{}")
            .matchAll(/\.([a-zA-Z_][\w-]*)/g),
        ].map((m) => m[1]!),
      );
      for (const name of names) {
        const prefix = name.slice(0, name.lastIndexOf("-") + 1);
        const built = prefix.length > 3 && sources.includes(`${prefix}\${`);
        if (
          !sources.includes(name) &&
          !html.includes(name) &&
          !built &&
          !LIBRARY_CLASSES.has(name)
        )
          unused.push(`${f}: .${name}`);
      }
    }
    expect(unused).toEqual([]);
  });
});
