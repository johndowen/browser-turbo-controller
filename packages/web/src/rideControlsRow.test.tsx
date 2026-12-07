import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ControlBar, type ControlBarProps } from "./ControlBar.js";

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
const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");
const rules = (selector: string) =>
  [
    ...css.matchAll(
      new RegExp(
        `${selector.replace(/[.[\]>]/g, "\\$&")}\\s*\\{([^}]*)\\}`,
        "g",
      ),
    ),
  ]
    .map((m) => m[1])
    .join("\n");
const html = renderToStaticMarkup(<ControlBar {...BAR} />);

it("1022-S1 every Ride control is one icon button named by its label in a single non-wrapping row", () => {
  const row = html.slice(html.indexOf("control-bar__row"));
  let from = 0;
  for (const label of [
    "Move controls",
    "Pause",
    "−1%",
    "Intensity",
    "+1%",
    "Skip step",
    "Lap",
    "Finish",
    "Discard…",
  ]) {
    const at = row.indexOf(label, from);
    expect(at, label).toBeGreaterThan(-1);
    from = at;
  }
  expect(html.match(/<svg/g)?.length ?? 0).toBeGreaterThanOrEqual(6);
  expect(rules(".control-bar__row")).toContain("flex-wrap: nowrap");
  expect(rules(".control-bar__row button")).toContain("min-height: 40px");
  expect(rules(".control-bar__label")).toContain("position: absolute");
});

it("1022-S2 Discard… is the last control, set 24px from Finish by a divider", () => {
  const finish = html.indexOf("Finish");
  const divider = html.indexOf("control-bar__divider");
  const discard = html.indexOf("Discard…");
  expect(finish).toBeGreaterThan(-1);
  expect(divider).toBeGreaterThan(finish);
  expect(discard).toBeGreaterThan(divider);
  expect(html.indexOf("<button", divider)).toBe(html.lastIndexOf("<button"));
  expect(html.slice(divider, html.lastIndexOf("<button"))).not.toContain(
    "<button",
  );
  expect(rules(".control-bar__divider")).toContain("margin: 0 var(--space-3)");
});
