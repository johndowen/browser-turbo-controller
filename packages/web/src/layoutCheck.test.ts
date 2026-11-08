// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  checkLayout,
  type LayoutBox,
  type LayoutScreen,
} from "./layoutCheck.js";

const dir = new URL("./", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, dir), "utf8");
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "");

const WIDTHS = [390, 768, 1280] as const;
const REM = 16;

/** Each main screen, the sources that build it, and the stylesheets it relies on. */
const SCREENS: Record<string, readonly string[]> = {
  setup: ["SetupFlow.tsx", "RiderForm.tsx", "IntervalsForm.tsx"],
  Workouts: [
    "WorkoutLibrary.tsx",
    "WorkoutEditor.tsx",
    "VisualBlocks.tsx",
    "StepPanel.tsx",
    "TextNotation.tsx",
    "WorkoutGraph.tsx",
    "PatternPanel.tsx",
    "PatternGallery.tsx",
  ],
  Calendar: ["CalendarView.tsx"],
  Fitness: ["FitnessView.tsx"],
  History: ["RideHistory.tsx", "LapTable.tsx"],
  Settings: [
    "SettingsScreen.tsx",
    "RiderForm.tsx",
    "IntervalsForm.tsx",
    "SyncIntervals.tsx",
    "ImportFit.tsx",
  ],
  "pre-ride": ["PreRide.tsx"],
  Ride: ["RideScreen.tsx", "LapTable.tsx"],
};
const WITH_MENU = new Set([
  "Workouts",
  "Calendar",
  "Fitness",
  "History",
  "Settings",
]);

const css = strip(
  [
    "tokens.css",
    "bottomMenu.css",
    "forms.css",
    "workouts.css",
    "calendar.css",
    "fitness.css",
    "history.css",
    "preRide.css",
    "ride.css",
    "remote.css",
  ]
    .map(read)
    .join("\n"),
);

const tokens = new Map<string, string>();
for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
  if (!tokens.has(m[1]!)) tokens.set(m[1]!, m[2]!.trim());

/** Resolve a length (px, rem, var(--token)) to pixels, or null when it is not a plain length. */
function px(value: string): number | null {
  const v = value.trim();
  const variable = /^var\((--[\w-]+)\)$/.exec(v);
  if (variable) return px(tokens.get(variable[1]!) ?? "");
  const n = /^(-?[\d.]+)(px|rem)$/.exec(v);
  if (!n) return null;
  return Number(n[1]) * (n[2] === "rem" ? REM : 1);
}
const token = (name: string): number => px(`var(${name})`) ?? Number.NaN;

interface Rule {
  readonly selector: string;
  readonly props: Map<string, string>;
}
const rules: Rule[] = [];
for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
  const props = new Map<string, string>();
  for (const d of m[2]!.split(";")) {
    const i = d.indexOf(":");
    if (i > 0) props.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
  }
  for (const selector of m[1]!.split(","))
    rules.push({ selector: selector.trim(), props });
}

function classesUsedBy(files: readonly string[]): Set<string> {
  const used = new Set<string>();
  for (const f of files)
    for (const m of read(f).matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g))
      for (const c of (m[1] ?? m[2] ?? "").split(/[\s$]+/))
        if (/^[\w-]+$/.test(c)) used.add(c);
  return used;
}

function menuHeight(): number {
  // Item: vertical padding on both sides plus a 1.25em icon, the gap and a normal-height label stacked.
  const item =
    2 * token("--space-3") + 1.25 * REM + token("--space-0") + 1.2 * REM;
  return 2 * token("--space-2") + item;
}

/** A screen as the stylesheets lay it out: every fixed-width rule it uses becomes a control row. */
function modelScreen(name: string, viewportWidth: number): LayoutScreen {
  const used = classesUsedBy(SCREENS[name]!);
  const column =
    Math.min(viewportWidth, token("--content-width")) - 2 * token("--space-4");
  const controls: LayoutBox[] = [];
  let top = 0;
  for (const r of rules) {
    const last = /\.([\w-]+)(?:[:[][^\s]*)?$/.exec(r.selector)?.[1];
    if (!last || !used.has(last) || r.props.get("position") === "absolute")
      continue;
    for (const prop of ["width", "min-width"]) {
      const w = px(r.props.get(prop) ?? "");
      if (w !== null && w > 0)
        controls.push({
          name: `.${last} ${prop}`,
          left: token("--space-4"),
          top: (top += 100),
          width: w,
          height: 40,
        });
    }
  }
  controls.push({
    name: "last control",
    left: token("--space-4"),
    top: (top += 100),
    width: column,
    height: 48,
  });
  const viewportHeight = viewportWidth === 390 ? 800 : 720;
  const menuH = menuHeight();
  const withMenu = WITH_MENU.has(name);
  return {
    viewportWidth,
    viewportHeight,
    controls,
    menu: withMenu
      ? {
          name: "bottom menu",
          left: 0,
          top: viewportHeight - token("--space-3") - menuH,
          width: viewportWidth,
          height: menuH,
        }
      : null,
    bottomClearance: padBottomOfAppMain(),
  };
}

function padBottomOfAppMain(): number {
  const rule = rules.find((r) => r.selector === ".app-main");
  const padding = (rule?.props.get("padding") ?? "").split(/\s+/);
  return px(padding[2] ?? padding[0] ?? "") ?? 0;
}

const box = (
  name: string,
  left: number,
  top: number,
  width: number,
  height: number,
): LayoutBox => ({ name, left, top, width, height });

describe("layout check", () => {
  it("fails on a deliberately overlapping layout", () => {
    const screen: LayoutScreen = {
      viewportWidth: 390,
      viewportHeight: 800,
      menu: null,
      bottomClearance: 0,
      controls: [
        box("Name field", 16, 0, 300, 40),
        box("Start ride", 200, 10, 150, 40),
      ],
    };
    expect(checkLayout(screen)).toEqual(["Name field overlaps Start ride"]);
  });

  it("fails when the page scrolls sideways", () => {
    const screen: LayoutScreen = {
      viewportWidth: 390,
      viewportHeight: 800,
      menu: null,
      bottomClearance: 0,
      controls: [box("Wide field", 16, 0, 500, 40)],
    };
    expect(checkLayout(screen)).toEqual([
      "Wide field makes the page scroll sideways at 390px",
    ]);
  });

  it("fails when the last control is hidden behind the menu", () => {
    const screen: LayoutScreen = {
      viewportWidth: 390,
      viewportHeight: 800,
      bottomClearance: 0,
      menu: box("bottom menu", 0, 700, 390, 90),
      controls: [box("Delete", 16, 0, 100, 40)],
    };
    expect(checkLayout(screen)).toEqual([
      "Delete is hidden behind the bottom menu",
    ]);
    expect(checkLayout({ ...screen, bottomClearance: 100 })).toEqual([]);
  });

  for (const name of Object.keys(SCREENS)) {
    for (const width of WIDTHS) {
      it(`${name} at ${width}px has no overlap, sideways scroll or control hidden by the menu`, () => {
        expect(checkLayout(modelScreen(name, width))).toEqual([]);
      });
    }
  }

  it("catches a menu taller than the clearance the content leaves for it", () => {
    const screen = modelScreen("Workouts", 390);
    expect(checkLayout({ ...screen, bottomClearance: 0 })).toEqual([
      "last control is hidden behind the bottom menu",
    ]);
  });
});
