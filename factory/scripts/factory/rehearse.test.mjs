import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import {
  buildTree,
  factoryFiles,
  outsideDependencies,
  rehearse,
  SOURCE_NOTE,
  testFilesIn,
} from "./rehearse.mjs";

const realManifest = JSON.parse(
  readFileSync(
    new URL("../../../scripts/factory/manifest.json", import.meta.url),
    "utf8",
  ),
);
const repoRoot = new URL("../../../", import.meta.url).pathname;

function miniRepo(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "mini-repo-"));
  const files = {
    "factory/a.mjs": 'import { b } from "./b.mjs";\nexport const a = b;\n',
    "factory/b.mjs": "export const b = 1;\n",
    "factory/a.test.mjs": 'import "./a.mjs";\n',
    "app/secret.mjs": "export const s = 1;\n",
    ...extra,
  };
  const manifest = { files: {} };
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
    manifest.files[path] = {
      class: path.startsWith("app/") ? "project" : "factory",
    };
  }
  mkdirSync(join(root, "scripts/factory"), { recursive: true });
  writeFileSync(
    join(root, "scripts/factory/manifest.json"),
    JSON.stringify(manifest),
  );
  const git = (...a) =>
    execFileSync("git", a, {
      cwd: root,
      env: Object.fromEntries(
        Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
      ),
    });
  git("init", "-q");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x");
  mkdirSync(join(root, "node_modules"));
  return root;
}

function listAll(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? listAll(join(dir, e.name), base)
      : [join(dir, e.name).slice(base.length + 1)],
  );
}

describe("the extraction rehearsal", () => {
  it("builds the tree from the boundary only, with a note of the source commit", () => {
    const dest = mkdtempSync(join(tmpdir(), "tree-"));
    const files = buildTree({
      manifest: realManifest,
      readFile: (p) => readFileSync(join(repoRoot, p)),
      dest,
      commit: "abc123",
    });
    const built = listAll(dest).filter((p) => p !== SOURCE_NOTE);
    assert.deepEqual(built.sort(), factoryFiles(realManifest));
    assert.deepEqual(built.sort(), [...files].sort());
    assert.equal(
      JSON.parse(readFileSync(join(dest, SOURCE_NOTE), "utf8")).sourceCommit,
      "abc123",
    );
    for (const [path, entry] of Object.entries(realManifest.files)) {
      if (entry.class !== "factory") assert.ok(!existsSync(join(dest, path)));
    }
  });

  it("installs into an app that keeps its own files and passes the tests", () => {
    const root = mkRoot();
    const seen = [];
    const result = rehearse({
      root,
      out: () => {},
      runTests: (cwd, tests) => {
        seen.push({ cwd, tests });
        assert.ok(existsSync(join(cwd, "app/secret.mjs")));
        assert.ok(existsSync(join(cwd, "factory/a.mjs")));
        return { status: 0, out: "" };
      },
    });
    assert.equal(result.ok, true);
    assert.deepEqual(seen[0].tests, ["factory/a.test.mjs"]);
    assert.deepEqual(testFilesIn(["x.test.ts", "y.mjs"]), ["x.test.ts"]);
  });

  it("this app's built tree carries the same prompts and gates as today", () => {
    const dest = mkdtempSync(join(tmpdir(), "tree-"));
    buildTree({
      manifest: realManifest,
      readFile: (p) => readFileSync(join(repoRoot, p)),
      dest,
      commit: "abc",
    });
    for (const path of [
      "factory/.sandcastle/gates.ts",
      ...factoryFiles(realManifest).filter((p) => p.includes("/prompts/")),
    ]) {
      assert.deepEqual(
        readFileSync(join(dest, path)),
        readFileSync(join(repoRoot, path)),
        path,
      );
    }
    assert.ok(factoryFiles(realManifest).some((p) => p.includes("/prompts/")));
  });

  it("fails when a factory file depends on a file outside the boundary", () => {
    const root = miniRepo({
      "factory/c.mjs": 'import { s } from "../app/secret.mjs";\n',
    });
    const result = rehearse({
      root,
      out: () => {},
      runTests: () => assert.fail("must not run tests"),
    });
    assert.equal(result.ok, false);
    assert.match(
      result.error,
      /factory\/c\.mjs: depends on "..\/app\/secret\.mjs"/,
    );
    assert.deepEqual(
      outsideDependencies(["x.mjs"], () => 'const s = "import(\\"./q.js\\")";'),
      [],
    );
  });

  it("fails when the installed factory fails its own tests", () => {
    const result = rehearse({
      root: mkRoot(),
      out: () => {},
      runTests: () => ({ status: 1, out: "boom" }),
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /boom/);
  });
});

function mkRoot() {
  return miniRepo();
}
