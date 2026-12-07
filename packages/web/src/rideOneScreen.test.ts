import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");
const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const desktop = css.slice(css.lastIndexOf("@media (min-width: 1024px)"));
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

it("1024-S1 the Ride live view is sized by viewport height so controls, gauge, Lap line, nine pills and chart fit 390x844 and 1280x720", () => {
  expect(body(css, ".ride-live .ride-dial")).toMatch(/\d+dvh/);
  expect(body(css, ".ride-live__chart")).toContain("height: 5rem");
  expect(body(css, ".ride-messages")).toContain("min-height: 0");
  expect(body(css, ".ride-header")).toContain('"back text chip"');
  expect(body(desktop, ".ride-live .ride-dial")).toMatch(/\d+dvh/);
});

it("1024-S2 at 1280 wide each pill value, Lap left and To go included, is at least 28px", () => {
  const size = body(desktop, ".ride-live .ride-grid9 .ride-pill b");
  expect(size).toContain("font-size: var(--text-xl)");
  const xl = /--text-xl:\s*([\d.]+)rem/.exec(tokens);
  expect(Number(xl?.[1]) * 16).toBeGreaterThanOrEqual(28);
});
