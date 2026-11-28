import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { assertNeutralFile } from "../checks/neutralTest.mjs";
import { FIXTURE_PROJECT } from "../factory/tree-test.mjs";
import { findingFix } from "./findings.mjs";
import { deadCodeFindings, knipBinary } from "./knip.mjs";

const dirs = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function fixture(ignoreExportsUsedInFile) {
  const dir = mkdtempSync(join(tmpdir(), "dead-code-"));
  dirs.push(dir);
  for (const sub of ["src", "server", "tests", "live", "scripts"]) {
    mkdirSync(join(dir, sub));
  }
  writeFileSync(
    join(dir, "package.json"),
    '{"name":"fixture","type":"module"}',
  );
  writeFileSync(
    join(dir, "knip.json"),
    JSON.stringify({
      ignoreExportsUsedInFile,
      entry: [
        "src/index.ts",
        "server/*.ts",
        "tests/*.ts",
        "live/*.ts",
        "scripts/*.mjs",
      ],
      project: [
        "src/*.ts",
        "server/*.ts",
        "tests/*.ts",
        "live/*.ts",
        "scripts/*.mjs",
      ],
    }),
  );
  writeFileSync(
    join(dir, "src/index.ts"),
    'import { used } from "./lib";\nused();\n',
  );
  writeFileSync(
    join(dir, "src/lib.ts"),
    [
      "export const used = () => localOnly + 1;",
      "export const localOnly = 1;",
      "export const unusedAnywhere = 2;",
      "export const byApi = 1;",
      "export const byE2e = 1;",
      "export const byLive = 1;",
      "export const byScript = 1;",
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(dir, "server/a.ts"),
    'import { byApi } from "../src/lib";\nconsole.log(byApi);\n',
  );
  writeFileSync(
    join(dir, "tests/a.ts"),
    'import { byE2e } from "../src/lib";\nconsole.log(byE2e);\n',
  );
  writeFileSync(
    join(dir, "live/a.ts"),
    'import { byLive } from "../src/lib";\nconsole.log(byLive);\n',
  );
  writeFileSync(
    join(dir, "scripts/a.mjs"),
    'import { byScript } from "../src/lib";\nconsole.log(byScript);\n',
  );
  return dir;
}

const names = (findings) => findings.map((f) => f.name).sort();

describe("dead-code fixtures", () => {
  it("reports an export used only inside its own file, with the fix 'remove the export'", () => {
    const dir = fixture(false);
    const found = deadCodeFindings(dir);
    const local = found.find((f) => f.name === "localOnly");
    assert.ok(local);
    const source = readFileSync(join(dir, "src/lib.ts"), "utf8");
    assert.equal(findingFix(local, source), "remove the export");
  });

  it("does not report an export used only inside its own file when the setting ignores it", () => {
    assert.deepEqual(names(deadCodeFindings(fixture(true))), [
      "unusedAnywhere",
    ]);
  });

  it("reports an export referenced nowhere, with the fix 'remove it'", () => {
    const dir = fixture(false);
    const unused = deadCodeFindings(dir).find(
      (f) => f.name === "unusedAnywhere",
    );
    assert.ok(unused);
    const source = readFileSync(join(dir, "src/lib.ts"), "utf8");
    assert.equal(findingFix(unused, source), "remove it");
  });

  it("counts a name used only by server, tests, live or a script as used", () => {
    const found = names(deadCodeFindings(fixture(false)));
    for (const name of ["byApi", "byE2e", "byLive", "byScript"]) {
      assert.ok(!found.includes(name), `${name} was reported`);
    }
  });
});

describe("the repository's own dead-code check", () => {
  it("records the correction in the guardrail ledger with its check", () => {
    const ledger = JSON.parse(
      readFileSync("factory/scripts/checks/guardrails.json", "utf8"),
    );
    const entry = ledger.find((e) => e.check === "dead-code");
    assert.equal(entry.kind, "mechanical");
    assert.match(entry.name, /Unneeded exports/);
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});

it("stands alone: the tree tests run against a shipped fixture project", () => {
  assert.equal(FIXTURE_PROJECT, "factory/fixture-project");
});

describe("knip is found in the project first", () => {
  it("runs the knip in the project's node_modules/.bin", () => {
    const dir = mkdtempSync(join(tmpdir(), "dead-code-bin-"));
    dirs.push(dir);
    mkdirSync(join(dir, "node_modules", ".bin"), { recursive: true });
    const bin = join(dir, "node_modules", ".bin", "knip");
    writeFileSync(bin, '#!/bin/sh\necho \'{"files":[],"issues":[]}\'\n', {
      mode: 0o755,
    });
    const before = process.cwd();
    process.chdir(dir);
    try {
      assert.equal(knipBinary(), join(dir, "node_modules", ".bin", "knip"));
      assert.deepEqual(deadCodeFindings(dir), []);
    } finally {
      process.chdir(before);
    }
  });
});
