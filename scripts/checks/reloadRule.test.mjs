import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { expect } from "./expectShim.mjs";
import { projectChecks } from "./projectLayer.mjs";
import { reloadProblems } from "./reloadRule.mjs";

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === "node_modules"
      ? []
      : e.isDirectory()
        ? walk(join(dir, e.name))
        : [join(dir, e.name)],
  );
const ctx = { list: (d) => walk(d), read: (f) => readFileSync(f, "utf8") };

const sample = (title, reloads = 1) =>
  `test("${title}", async ({ page }) => {\n${"  await page.reload();\n".repeat(reloads)}});\n`;

describe("1184-S5 a new page.reload() in an e2e test", () => {
  it("1184-S5 fails and names the file and test", () => {
    const problems = reloadProblems(
      [["e2e/new.spec.ts", sample("shows the Ride")]],
      "",
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("e2e/new.spec.ts");
    expect(problems[0]).toContain("shows the Ride");
  });
  it("1184-S5 a second reload in a baseline test also fails", () => {
    const baseline = "e2e/a.spec.ts | shows the Ride | 1";
    expect(
      reloadProblems([["e2e/a.spec.ts", sample("shows the Ride")]], baseline),
    ).toEqual([]);
    expect(
      reloadProblems(
        [["e2e/a.spec.ts", sample("shows the Ride", 2)]],
        baseline,
      ),
    ).toHaveLength(1);
  });
  it("1184-S5 a title with 'after a reload' passes", () => {
    expect(
      reloadProblems(
        [["e2e/b.spec.ts", sample("keeps data after a reload")]],
        "",
      ),
    ).toEqual([]);
  });
});

describe("1184-S6 this repository", () => {
  it("1184-S6 the reload check passes and the baseline holds 32 reloads", () => {
    const check = projectChecks.find((c) => c.name === "page-reload");
    expect(check?.run(ctx)).toEqual([]);
    const total = readFileSync("scripts/checks/reload-baseline.txt", "utf8")
      .split("\n")
      .filter(Boolean)
      .reduce(
        (sum, row) => sum + Number(row.slice(row.lastIndexOf(" | ") + 3)),
        0,
      );
    expect(total).toBe(32);
  });
});
