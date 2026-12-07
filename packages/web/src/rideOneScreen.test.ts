import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");
const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const desktop = css.slice(
  css.indexOf(".ride-live .ride-readouts {\n  display: grid"),
);
const body = (src: string, selector: string) =>
  [
    ...src.matchAll(
      new RegExp(
        `${selector.replace(/[.[\]>]/g, "\\$&")}\\s*\\{([^}]*)\\}`,
        "g",
      ),
    ),
  ]
    .map((m) => m[1])
    .join("\n");

it("1024-S2 at 1280 wide each pill value, Lap left and To go included, is at least 28px", () => {
  const size = body(desktop, ".ride-live .ride-grid9 .ride-pill b");
  expect(size).toContain("font-size: var(--text-tile)");
  const xl = /--text-tile:\s*([\d.]+)rem/.exec(tokens);
  expect(Number(xl?.[1]) * 16).toBeGreaterThanOrEqual(28);
});
