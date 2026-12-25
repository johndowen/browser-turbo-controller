import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { reloadProblems } from "./reloadRule.mjs";

const root = new URL("../../", import.meta.url).pathname;
const specs = readdirSync(join(root, "e2e"))
  .filter((f) => f.endsWith(".spec.ts"))
  .map((f) => [`e2e/${f}`, readFileSync(join(root, "e2e", f), "utf8")]);
const baseline = readFileSync(
  join(root, "scripts/checks/reload-baseline.txt"),
  "utf8",
);
const problemsFor = (file) =>
  reloadProblems(specs, baseline).filter((p) => p.includes(file));

describe("1968-S1 Weight typed then Enter saves the Profile", () => {
  it("1968-S1 the Enter-driven Settings test is recorded in the reload baseline under its id", () => {
    expect(
      specs.find(([f]) => f === "e2e/settings-autosave.spec.ts")[1],
    ).toMatch(/1968-S1 .*\n[\s\S]*press\("Enter"\)/);
    expect(problemsFor("settings-autosave")).toEqual([]);
    expect(baseline).toContain("1968-S1 Settings save themselves");
  });
});

describe("1968-S2 FTP typed then Enter saves the Profile", () => {
  it("1968-S2 the FTP test presses Enter after typing 200 and its reloads are baselined", () => {
    const src = specs.find(([f]) => f === "e2e/workouts.spec.ts")[1];
    expect(src).toMatch(
      /1968-S2 [\s\S]*fill\("200"\);?\s*\n\s*await[^\n]*press\("Enter"\)/,
    );
    expect(reloadProblems(specs, baseline)).toEqual([]);
  });
});
