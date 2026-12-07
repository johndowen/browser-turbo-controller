import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ControlBar, type ControlBarProps } from "./ControlBar.js";

const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
const tokens = read("./tokens.css");
const components = read("./components.css");
const ride = read("./ride.css");
const esc = (s: string) => s.replace(/[.[\]>()=":]/g, "\\$&");
const rules = (css: string, selector: string) =>
  [
    ...css.matchAll(
      new RegExp(`(?:^|\\})\\s*${esc(selector)}\\s*\\{([^}]*)\\}`, "g"),
    ),
  ]
    .map((m) => m[1])
    .join("\n");
const BAR: ControlBarProps = {
  dock: "bottom",
  onDock: () => undefined,
  paused: false,
  over: false,
  intensity: 100,
  lowerDisabled: false,
  raiseDisabled: false,
  onToggle: () => undefined,
  onLower: () => undefined,
  onRaise: () => undefined,
  onSkip: () => undefined,
  onLap: () => undefined,
  onFinish: () => undefined,
  onDiscard: () => undefined,
};
const html = renderToStaticMarkup(<ControlBar {...BAR} />);

describe("1090-S1 the shared Button is a solid rounded button with a subtle border", () => {
  const btn = rules(components, ".btn");
  it("1090-S1 has a 14px radius, a subtle 1px border and weight 600", () => {
    expect(tokens).toMatch(/--radius-button:\s*14px/);
    expect(tokens).toMatch(/--color-border-subtle:\s*#/);
    expect(btn).toContain("border-radius: var(--radius-button)");
    expect(btn).toContain("1px solid var(--color-border-subtle)");
    expect(btn).toContain("font-weight: 600");
  });
  it("1090-S1 fills one step lighter than the card and keeps the accent primary", () => {
    expect(tokens).toMatch(/--color-surface-raised:\s*#/);
    expect(btn).toContain("background: var(--color-surface-raised)");
    expect(rules(components, ".btn--primary")).toContain(
      "background: var(--color-accent)",
    );
  });
});

describe("1090-S2 intensity group", () => {
  it("1090-S2 is a bordered group named Intensity of 56px with 56px buttons", () => {
    expect(html).toMatch(/role="group"[^>]*aria-label="Intensity"/);
    const g = rules(ride, ".control-bar__row .control-bar__intensity");
    expect(g).toContain("height: 56px");
    expect(g).toContain("min-height: 56px");
    expect(g).toContain("1px solid var(--color-border-subtle)");
    expect(
      rules(ride, ".control-bar__row .control-bar__intensity button"),
    ).toContain("min-height: 56px");
  });
});

describe("1090-S3 Finish and Discard are colour-coded", () => {
  it("1090-S3 Finish is green and Discard a red 56px square", () => {
    const f = rules(ride, ".control-bar__row .control-bar__finish");
    expect(f).toMatch(/background:[^;]*var\(--color-finish/);
    expect(f).toMatch(/border-color:[^;]*var\(--color-success/);
    expect(f).toMatch(/color:\s*var\(--color-finish-text/);
    const d = rules(ride, ".control-bar__row .control-bar__discard");
    expect(d).toContain("width: 56px");
    expect(d).toContain("height: 56px");
    expect(d).toMatch(/background:[^;]*var\(--color-discard/);
    expect(d).toMatch(/border-color:[^;]*var\(--color-danger/);
    expect(html).toMatch(/control-bar__finish[^>]*>[\s\S]*Finish/);
    expect(html).toMatch(/control-bar__discard[^>]*>[\s\S]*Discard…/);
  });
});

describe("1090-S4 Finish and Discard sit at the right end", () => {
  it("1090-S4 the first of them takes the free space on the left", () => {
    expect(rules(ride, ".control-bar__row .control-bar__finish")).toContain(
      "margin-inline-start: auto",
    );
    expect(rules(ride, ".control-bar__row")).toMatch(
      /justify-content:\s*flex-start/,
    );
  });
});

describe("1090-S5 tiles and lap line", () => {
  it("1090-S5 have a 16px radius and the subtle border", () => {
    expect(tokens).toMatch(/--radius-tile:\s*16px/);
    for (const sel of [
      ".ride-vitals .ride-pill,\n.ride-live .ride-grid9 .ride-pill",
      ".ride-lapline",
    ]) {
      const i = ride.indexOf(`${sel} {`);
      expect(i, sel).toBeGreaterThan(-1);
      const r = ride.slice(i, ride.indexOf("}", i));
      expect(r, sel).toContain("border-radius: var(--radius-tile)");
      expect(r, sel).toContain("1px solid var(--color-border-subtle)");
    }
  });
});

describe("1090-S6 the Ride control bar keeps its controls", () => {
  it("1090-S6 still draws every control with its accessible name", () => {
    for (const name of ["Pause", "Skip step", "Lap", "Finish", "Discard"]) {
      expect(html, name).toContain(name);
    }
  });
});
