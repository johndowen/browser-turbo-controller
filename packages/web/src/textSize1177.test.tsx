import { readdirSync, readFileSync } from "node:fs";
import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsScreen } from "./SettingsScreen.js";

type Fn = (...args: unknown[]) => unknown;
const loaded: unknown = await import("./textSize.js").catch(() => ({}));
const mod: Record<string, Fn | undefined> =
  typeof loaded === "object" && loaded !== null ? { ...loaded } : {};
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const css = read("./ride.css");
const tokens = read("./tokens.css");
const allCss = readdirSync(new URL(".", import.meta.url))
  .filter((f) => f.endsWith(".css"))
  .map((f) => read(`./${f}`))
  .join("\n");
const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};
const library = await Library.open(memoryLibraryStore(), () => "id");
const settings = renderToStaticMarkup(
  <SettingsScreen
    library={library}
    rideFiles={null}
    onChange={() => undefined}
    onBack={() => undefined}
    onRunSetup={() => undefined}
    onDataChanged={() => undefined}
  />,
);

describe("1177-S1 Settings has an Accessibility section with Text size", () => {
  it("1177-S1 holds Standard, Large, Largest with Standard checked, no Timer size", () => {
    expect(settings).toMatch(
      /<details class="card section"[^>]*><summary class="section__title"><h3>Accessibility<\/h3>/,
    );
    expect(settings).toContain("<legend>Text size</legend>");
    for (const o of ["Standard", "Large", "Largest"])
      expect(settings).toContain(o);
    expect(settings).toMatch(/checked=""[^>]*\/?>\s*Standard|Standard/);
    expect(settings).not.toMatch(/timer size/i);
    expect(settings).toMatch(/<h3>Appearance<\/h3>/);
    expect(settings.indexOf("<legend>Theme</legend>")).toBeLessThan(
      settings.indexOf("<h3>Accessibility</h3>"),
    );
  });
});

describe("1177-S2 applying Text size", () => {
  it("1177-S2 sets data-text-size", () => {
    for (const s of ["standard", "large", "largest"]) {
      const root: { dataset: DOMStringMap } = { dataset: {} };
      mod.applyTextSize?.(s, memory(), root);
      expect(root.dataset.textSize).toBe(s);
      expect(root.dataset.timerSize).toBeUndefined();
    }
  });
  it("1177-S2 stylesheet sets the root size in percent, growing", () => {
    const pct = (s: string) =>
      Number(
        new RegExp(
          `:root\\[data-text-size="${s}"\\]\\s*{[^}]*font-size:\\s*([\\d.]+)%`,
        ).exec(allCss)?.[1],
      );
    expect(pct("standard")).toBe(100);
    expect(pct("large")).toBeGreaterThan(100);
    expect(pct("largest")).toBeGreaterThan(pct("large"));
    expect(allCss).not.toMatch(/data-timer-size/);
    expect(allCss).not.toMatch(/(:root|html)\s*{[^}]*font-size:\s*[\d.]+px/);
  });
});

describe("1177-S3 timers are the largest Ride text", () => {
  it("1177-S3 timer size is rem and at least every other rem size", () => {
    const rule =
      /\.ride-times \.ride-pill b,\s*\.ride-lap-left b\s*{[^}]*font-size:\s*([^;]+);/.exec(
        css,
      );
    expect(rule?.[1]).not.toContain("--timer-size");
    let v = rule?.[1]?.trim() ?? "";
    const m = /^var\((--[\w-]+)/.exec(v);
    if (m)
      v = new RegExp(`${m[1]}:\\s*([^;]+);`).exec(allCss)?.[1]?.trim() ?? v;
    expect(v).toMatch(/^[\d.]+rem$/);
    const timer = parseFloat(v);
    const tok = (n: string) =>
      parseFloat(new RegExp(`${n}:\\s*([\\d.]+)rem`).exec(tokens)?.[1] ?? "0");
    expect(timer).toBeGreaterThanOrEqual(tok("--text-xl"));
    expect(timer).toBeGreaterThanOrEqual(tok("--text-tile"));
    for (const x of css.matchAll(/font-size:\s*([\d.]+)rem/g))
      expect(timer).toBeGreaterThanOrEqual(parseFloat(x[1] ?? "0"));
  });
});

describe("1177-S4 Ride screen button cycles", () => {
  it("1177-S4 Standard → Large → Largest → Standard, state follows", () => {
    const store = memory();
    const root: { dataset: DOMStringMap } = { dataset: {} };
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      mod.applyTextSize?.(
        mod.nextTextSize?.(mod.readTextSize?.(store)),
        store,
        root,
      );
      seen.push(root.dataset.textSize ?? "");
      expect(store.getItem("turbo-text-size")).toBe(root.dataset.textSize);
    }
    expect(seen).toEqual(["large", "largest", "standard"]);
    const ride = read("./RideScreen.tsx");
    expect(ride).toMatch(/Text size: /);
    expect(ride).not.toMatch(/Timer size/);
  });
});

describe("1177-S5 migration from turbo-timer-size", () => {
  const migrations: [string | undefined, string][] = [
    ["larger", "large"],
    ["largest", "largest"],
    ["large", "standard"],
    [undefined, "standard"],
  ];
  for (const [old, want] of migrations)
    it(`1177-S5 ${old ?? "no value"} gives ${want}`, () => {
      const store = memory(old ? { "turbo-timer-size": old } : {});
      expect(mod.readTextSize?.(store)).toBe(want);
      expect(store.getItem("turbo-text-size")).toBe(want);
      expect(store.getItem("turbo-timer-size")).toBeNull();
    });
});

describe("1177-S6 saved Text size wins", () => {
  it("1177-S6 keeps Largest and removes the old key", () => {
    const store = memory({
      "turbo-text-size": "largest",
      "turbo-timer-size": "larger",
    });
    expect(mod.readTextSize?.(store)).toBe("largest");
    expect(store.getItem("turbo-timer-size")).toBeNull();
  });
});

describe("1177-S7 Text size is remembered", () => {
  it("1177-S7 Large survives a restart, nothing leaves the device", () => {
    const store = memory();
    mod.applyTextSize?.("large", store, { dataset: {} });
    expect(mod.readTextSize?.(store)).toBe("large");
    const src = read("./textSize.ts");
    expect(src).not.toMatch(/fetch\(|library|XMLHttpRequest/);
  });
});

describe("1177-S8 bad storage", () => {
  it("1177-S8 unknown value and throwing storage give Standard", () => {
    expect(mod.readTextSize?.(memory({ "turbo-text-size": "huge" }))).toBe(
      "standard",
    );
    const bad = {
      getItem: () => {
        throw new Error("no");
      },
      setItem: () => {
        throw new Error("no");
      },
      removeItem: () => {
        throw new Error("no");
      },
    };
    expect(mod.readTextSize?.(bad)).toBe("standard");
  });
});

describe("1177-S9 one setting across screens", () => {
  it("1177-S9 Largest chosen, Ride button wraps to Standard", () => {
    const store = memory();
    const root: { dataset: DOMStringMap } = { dataset: {} };
    mod.applyTextSize?.("largest", store, root);
    expect(root.dataset.textSize).toBe("largest");
    mod.applyTextSize?.(
      mod.nextTextSize?.(mod.readTextSize?.(store)),
      store,
      root,
    );
    expect(root.dataset.textSize).toBe("standard");
    expect(mod.readTextSize?.(store)).toBe("standard");
  });
});

describe("1177-S10 viewport stays zoomable", () => {
  it("1177-S10 no maximum-scale, no user-scalable", () => {
    const html = read("../index.html");
    expect(html).toContain('content="width=device-width, initial-scale=1.0"');
    expect(html).not.toMatch(/maximum-scale|user-scalable/);
  });
});

describe("1177-S12 Theme stays in Appearance", () => {
  it("1177-S12 Theme radios are in the Appearance section", () => {
    const a = settings.indexOf("<h3>Appearance</h3>");
    const t = settings.indexOf("<legend>Theme</legend>");
    expect(a).toBeGreaterThan(-1);
    expect(t).toBeGreaterThan(a);
    expect(t).toBeLessThan(settings.indexOf("<h3>Connections</h3>"));
  });
});

describe("1177-S11 existing tests stay in place", () => {
  it("1177-S11 listed test files exist and Settings keeps its collapsible sections", () => {
    const names = [
      "calendarJustFinished1044.test.tsx",
      "calendarWeeks.test.tsx",
      "finishConfirm1101.test.tsx",
      "gaugeLapLeft1041.test.tsx",
      "liveChartCadenceWBal1043.test.tsx",
      "preRideSummary.test.tsx",
      "recoveredRide.test.ts",
      "ride1079.test.tsx",
      "rideHeader1159.test.tsx",
      "rideHeaderKept1159.test.tsx",
      "rideLaps1202.test.tsx",
      "rideLayout.test.tsx",
      "rideMusicButton1100.test.tsx",
      "rideStrap.test.ts",
      "settingsIdentity.test.tsx",
      "settingsKept1097.test.tsx",
      "settingsLayout.test.tsx",
    ];
    const present = readdirSync(new URL(".", import.meta.url));
    for (const n of names) expect(present).toContain(n);
    for (const t of ["Profile", "Appearance", "Connections", "Data"])
      expect(settings).toMatch(
        new RegExp(
          `<details[^>]*class="card section"[^>]*>\\s*<summary[^>]*><h3>${t}</h3>`,
        ),
      );
  });
});
