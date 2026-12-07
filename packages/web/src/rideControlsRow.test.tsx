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
