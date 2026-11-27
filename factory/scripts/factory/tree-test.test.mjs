import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  assembleProject,
  FIXTURE_PROJECT,
  fixtureFile,
  runTreeTests,
  shippedFixtureFile,
} from "./tree-test.mjs";

const made = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function miniTree(files) {
  const tree = mkdtempSync(join(tmpdir(), "mini-tree-"));
  made.push(tree);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(tree, path, ".."), { recursive: true });
    writeFileSync(join(tree, path), body);
  }
  symlinkSync(join(process.cwd(), "node_modules"), join(tree, "node_modules"));
  return tree;
}

const quiet = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => k !== "NODE_TEST_CONTEXT"),
);

describe("the tree's tests run in a project made of the tree and its fixture project", () => {
  it("overlays the fixture project on the tree and leaves nothing else in the project", () => {
    const tree = miniTree({
      "factory/a.mjs": "export {};\n",
      [`${FIXTURE_PROJECT}/factory.settings.json`]: "{}\n",
      [`${FIXTURE_PROJECT}/.github/workflows/ci.yml`]: "name: CI\n",
      [`${FIXTURE_PROJECT}/gitignore`]: "node_modules/\n",
    });
    const dest = mkdtempSync(join(tmpdir(), "assembled-"));
    made.push(dest);
    assembleProject({ tree, dest });
    assert.deepEqual(
      readdirSync(dest, { withFileTypes: true })
        .map((e) => e.name)
        .sort(),
      [
        ".git",
        ".github",
        ".gitignore",
        "factory",
        "factory.settings.json",
        "node_modules",
      ],
    );
    assert.ok(!existsSync(join(dest, FIXTURE_PROJECT)));
    assert.ok(existsSync(join(dest, "factory/a.mjs")));
  });

  it("fails a test that reads a project file the tree does not ship", () => {
    const tree = miniTree({
      "factory/reads.test.mjs":
        'import { readFileSync } from "node:fs";\nimport { it } from "node:test";\nit("reads", () => readFileSync("CLAUDE.md", "utf8"));\n',
      [`${FIXTURE_PROJECT}/factory.settings.json`]: "{}\n",
    });
    const status = runTreeTests({
      tree,
      tests: ["factory/reads.test.mjs"],
      env: quiet,
    });
    assert.notEqual(status, 0);
  });

  it("passes a test that reads a file of the fixture project", () => {
    const tree = miniTree({
      "factory/reads.test.mjs":
        'import { readFileSync } from "node:fs";\nimport { it } from "node:test";\nit("reads", () => readFileSync("factory.settings.json", "utf8"));\n',
      [`${FIXTURE_PROJECT}/factory.settings.json`]: "{}\n",
    });
    const status = runTreeTests({
      tree,
      tests: ["factory/reads.test.mjs"],
      env: quiet,
    });
    assert.equal(status, 0);
  });
});

describe("fixtureFile", () => {
  it("names the fixture project's file in the tree, and the project root's once the fixture is merged in", () => {
    const here = process.cwd();
    const tree = miniTree({ [`${FIXTURE_PROJECT}/a.json`]: "{}\n" });
    const merged = miniTree({ "a.json": "{}\n" });
    try {
      process.chdir(tree);
      assert.equal(fixtureFile("a.json"), `${FIXTURE_PROJECT}/a.json`);
      process.chdir(merged);
      assert.equal(fixtureFile("a.json"), "a.json");
    } finally {
      process.chdir(here);
    }
  });
});

describe("shippedFixtureFile", () => {
  it("fails for a file the tree does not ship", () => {
    const here = process.cwd();
    const tree = miniTree({ [`${FIXTURE_PROJECT}/a.json`]: "{}\n" });
    try {
      process.chdir(tree);
      assert.equal(shippedFixtureFile("a.json"), `${FIXTURE_PROJECT}/a.json`);
      assert.throws(
        () => shippedFixtureFile("CLAUDE-missing.md"),
        /not shipped/,
      );
    } finally {
      process.chdir(here);
    }
  });
});
