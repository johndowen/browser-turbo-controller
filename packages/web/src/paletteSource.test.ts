// biome-ignore-all lint/style/noNonNullAssertion: colour maths on known-present tokens; checked by the tests
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { resolveTheme, THEME_CHOICES, type Theme, ZONES } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { contrastRatio, DARK, LIGHT } from "./dial.js";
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

describe("2432 zone colours", () => {
  const zoneTokens = (theme: Theme): Record<string, string> => {
    const block =
      new RegExp(`:root\\[data-theme="${theme}"\\][^{]*\\{([^}]*)\\}`).exec(
        css,
      )?.[1] ?? "";
    return Object.fromEntries(
      [...block.matchAll(/(--color-zone-[\w]+):\s*(#[0-9a-fA-F]+);/g)].map(
        (m) => [m[1] ?? "", (m[2] ?? "").toLowerCase()],
      ),
    );
  };
  const DARK_ZONES = {
    "--color-zone-1": "#9aa3b2",
    "--color-zone-2": "#2f8fff",
    "--color-zone-3": "#3ecf7a",
    "--color-zone-ss": "#a8e63c",
    "--color-zone-4": "#ffd93b",
    "--color-zone-5": "#ff8a1f",
    "--color-zone-6": "#f0324a",
    "--color-zone-7": "#c77dff",
  };
  const LIGHT_ZONES = {
    "--color-zone-1": "#768194",
    "--color-zone-2": "#1a62d6",
    "--color-zone-3": "#149353",
    "--color-zone-ss": "#748800",
    "--color-zone-4": "#ecb400",
    "--color-zone-5": "#d75900",
    "--color-zone-6": "#a8122a",
    "--color-zone-7": "#8a3fd1",
  };

  it("2432-S1 every zone colour comes from one set per mode", async () => {
    const core = await import("@turbo/core");
    expect(zoneTokens("dark")).toEqual(DARK_ZONES);
    expect(zoneTokens("light")).toEqual(LIGHT_ZONES);
    expect(core.ZONES.map((z) => z.colour)).toEqual(
      [1, 2, 3, 4, 5, 6, 7].map((n) => `var(--color-zone-${n})`),
    );
    expect(core.workoutType("SS")?.colour).toBe("var(--color-zone-ss)");
    expect(read("./workouts.css")).toMatch(
      /\.wk-zone-pill \{[^}]*color: var\(--color-text\);[^}]*border: 1px solid var\(--zone\);/,
    );
    expect(read("./remote.css")).toMatch(
      /:root\[data-theme="light"\] \.remote-readouts__watts \{[^}]*color: var\(--color-text\);/,
    );
  });

  const linear = (hex: string, at: number): number => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const labPart = (t: number): number =>
    t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;
  const lab = (hex: string): number[] => {
    const r = linear(hex, 1);
    const g = linear(hex, 3);
    const b = linear(hex, 5);
    const x = labPart(
      (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047,
    );
    const y = labPart(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
    const z = labPart((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const deltaE = (a: string, b: string): number => {
    const other = lab(b);
    return Math.hypot(...lab(a).map((v, i) => v - (other[i] ?? 0)));
  };

  it.each(["dark", "light"] as const)(
    "2432-S2 Sweet Spot stands apart in %s",
    (theme) => {
      const z = zoneTokens(theme);
      const ss = z["--color-zone-ss"] ?? "#000000";
      expect(ss).not.toBe("#000000");
      for (const name of ["card", "track", "bg"])
        expect(contrastRatio(ss, token(theme, name))).toBeGreaterThanOrEqual(3);
      expect(deltaE(ss, z["--color-zone-3"] ?? "")).toBeGreaterThanOrEqual(35);
      expect(deltaE(ss, z["--color-zone-4"] ?? "")).toBeGreaterThanOrEqual(35);
    },
  );

  it("2432-S3 no old zone colour is left in the source", async () => {
    const { readdirSync, readFileSync: rf, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    const root = new URL("../../", import.meta.url).pathname;
    const files = [
      ...walk(join(root, "web/src")).filter((f) => /\.(tsx?|css)$/.test(f)),
      ...walk(join(root, "core/src")).filter((f) => /\.ts$/.test(f)),
    ].filter((f) => !/\.test\.tsx?$/.test(f));
    const old =
      /#(3d8685|388b42|9a7514|bc641a|d14f4f|9b61c9|d63d8f|ad6c17|81b0b0|7eb484|bda566|d39a6a|e18d8d|be98dc|e481b6)/i;
    expect(files.filter((f) => old.test(rf(f, "utf8")))).toEqual([]);
    const core = await import("@turbo/core");
    expect(Object.keys(core)).not.toContain("MAP_ZONE_COLOURS");
  });
});

const zoneColourModule: { zoneEdge?: (colour: string) => string } =
  await import("./zoneColour.js").catch(() => ({}));
const ruleBody = (file: string, selector: string): string => {
  const src = read(file);
  const at = src.indexOf(`${selector} {`);
  return at < 0 ? "" : src.slice(at, src.indexOf("}", at));
};

describe("2440-S1 Threshold marks get a thin darker edge in light mode", () => {
  it("2440-S1 the light edge is #a17a00, dark has none, and only Threshold answers with it", () => {
    const edge = (theme: Theme) => {
      const block =
        new RegExp(`:root\\[data-theme="${theme}"\\][^{]*\\{([^}]*)\\}`).exec(
          css,
        )?.[1] ?? "";
      return /--color-zone-4-edge:\s*([^;]+);/.exec(block)?.[1]?.trim();
    };
    expect(edge("dark")).toBe("transparent");
    expect(edge("light")).toBe("#a17a00");
    expect(
      ["card", "track", "bg"].map(
        (n) =>
          Math.round(contrastRatio("#a17a00", token("light", n)) * 100) / 100,
      ),
    ).toEqual([3.96, 3.03, 3.7]);
    const zoneEdge = zoneColourModule.zoneEdge ?? (() => "missing");
    expect(
      [...ZONES.map((z) => z.colour), "var(--color-zone-ss)"].map((c) =>
        zoneEdge(c),
      ),
    ).toEqual([
      "transparent",
      "transparent",
      "transparent",
      "var(--color-zone-4-edge)",
      "transparent",
      "transparent",
      "transparent",
      "transparent",
    ]);
  });
  it("2440-S3 the zone bars, pills and remote watts draw the edge from --zone-edge", () => {
    const inset = "box-shadow: inset 0 0 0 1px var(--zone-edge, transparent);";
    expect(ruleBody("./history.css", ".ride-zones-fill")).toContain(inset);
    expect(ruleBody("./ride.css", ".ride-zone")).toContain(inset);
    expect(ruleBody("./calendar.css", ".calendar-row__bar")).toContain(inset);
    expect(
      ruleBody("./calendar.css", '.calendar-row[data-zone="Z4"]'),
    ).toContain("--zone-edge: var(--color-zone-4-edge);");
    const pill = ruleBody("./workouts.css", ".wk-zone-pill").replace(
      /\s+/g,
      " ",
    );
    expect(pill).toContain(
      "box-shadow: 0 0 0 1px var(--zone-edge, transparent), inset 0 0 0 1px var(--zone-edge, transparent);",
    );
    const watts = ruleBody(
      "./remote.css",
      ':root[data-theme="light"] .remote-readouts__watts::after',
    );
    expect(watts).toContain("background: var(--zone-colour, transparent);");
    expect(watts).toContain(inset);
  });
});
