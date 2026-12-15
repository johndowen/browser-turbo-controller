import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { expect } from "./expectShim.mjs";
import { projectChecks } from "./projectLayer.mjs";
import { riderSettingsProblems } from "./riderSettingsRule.mjs";

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === "node_modules"
      ? []
      : e.isDirectory()
        ? walk(join(dir, e.name))
        : [join(dir, e.name)],
  );
const ctx = { list: (d) => walk(d), read: (f) => readFileSync(f, "utf8") };

describe("1171-S5 a direct read of a Rider setting", () => {
  for (const field of [
    "ftp",
    "wPrime",
    "riderWeight",
    "thresholdHeartRate",
    "startingForm",
  ])
    it(`1171-S5 library.${field} fails and names the file and line`, () => {
      const problems = riderSettingsProblems([
        [
          "packages/web/src/Sample.tsx",
          `export const a = 1;\nconst x = library.${field};\n`,
        ],
      ]);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("packages/web/src/Sample.tsx:2");
    });
});

describe("1171-S6 this repository", () => {
  it("1171-S6 the check passes and the ledger links the rule to it and its test", () => {
    const check = projectChecks.find((c) => c.name === "rider-settings");
    expect(check?.run(ctx)).toEqual([]);
    const ledger = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    );
    const entry = ledger.find((e) => e.check === "rider-settings");
    expect(entry?.incident).toContain(
      "scripts/checks/riderSettingsRule.test.mjs",
    );
  });
});
