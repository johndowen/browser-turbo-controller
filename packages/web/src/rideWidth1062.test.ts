import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const dir = new URL("./", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, dir), "utf8");
const css = read("ride.css");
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
const sheets = readdirSync(dir).filter((f) => f.endsWith(".css"));

it("1062-S1 the gauge is twice today's diameter, the chart twice today's height, and live blocks span the header's edges", () => {
  expect(body(css, ".ride-live .ride-dial")).toContain("680px");
  expect(body(css, ".ride-live__chart")).toContain("14rem");
  expect(body(css, ".ride-live .ride-grid9")).toContain("width: 100%");
  expect(body(css, ".ride-live .ride-grid9")).not.toContain("36rem");
  expect(body(css, ".ride-screen")).not.toContain("max-width");
});

it("1062-S2 the gauge and chart are sized by window height so the live view fits one screen", () => {
  expect(body(css, ".ride-live .ride-dial")).toMatch(/\d+dvh/);
  expect(body(css, ".ride-live__chart")).toMatch(/\d+dvh/);
});

it("1062-S3 no screen block sets its own column, so each fills the 1400px app column", () => {
  expect(read("tokens.css")).toContain("--content-width: 1400px");
  for (const sel of [".settings", ".setup", ".devices", ".preride"]) {
    const src = sheets.map(read).join("\n");
    expect(body(src, sel)).not.toContain("max-width");
  }
});

it("1062-S4 the only screen column width is --content-width", () => {
  const all = sheets.map(read).join("\n");
  expect(body(all, ".ride-screen")).not.toContain("1100px");
  expect(all).not.toMatch(/max-width:\s*(640px|560px|700px|32rem)\s*;/);
  expect(all).not.toContain("1100px;");
});
