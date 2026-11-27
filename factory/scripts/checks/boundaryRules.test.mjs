import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  boundaryImportProblems,
  boundaryNameProblems,
  boundaryProblems,
} from "./boundaryRules.mjs";
import { assertNeutralFile } from "./neutralTest.mjs";

const manifest = {
  "factory/a.mjs": { class: "factory" },
  "factory/b.mjs": { class: "factory" },
  "scripts/shots/x.mjs": { class: "project" },
  ".sandcastle/project/p.ts": { class: "project" },
};
const USER = ["Ri", "der"].join("");
const VIEW = ["scr", "een"].join("");
const imp = (src, path = "factory/a.mjs") =>
  boundaryImportProblems(path, src, manifest, ["@app/core"]);

describe("boundaryRules", () => {
  it("fails an import of app code", () => {
    assert.equal(
      imp('import x from "../packages/core/src/ride.ts";').length,
      1,
    );
    assert.equal(imp('import x from "@app/core/ride";').length, 1);
  });
  it("fails an import of project-layer code", () => {
    assert.equal(imp('import x from "../scripts/shots/x.mjs";').length, 1);
    assert.equal(
      imp('const x = await import("../.sandcastle/project/p.js");').length,
      1,
    );
  });
  it("allows an import of a file not yet divided out of the factory", () => {
    const m = { ...manifest, "scripts/checks/s.mjs": { class: "split" } };
    assert.deepEqual(
      boundaryImportProblems(
        "factory/a.mjs",
        'import x from "../scripts/checks/s.mjs";',
        m,
        [],
      ),
      [],
    );
  });
  it("ignores import-looking text inside a string", () => {
    assert.deepEqual(imp('const s = `import x from "@app/core";`;'), []);
  });
  it("allows an import of another factory file or a package", () => {
    assert.deepEqual(imp('import x from "./b.mjs";'), []);
    assert.deepEqual(imp('import x from "node:fs";'), []);
  });
  it("fails a factory file that names the app, its end user or its views", () => {
    assert.equal(
      boundaryNameProblems("factory/a.mjs", `// the ${USER}`).length,
      1,
    );
    assert.equal(
      boundaryNameProblems("factory/a.mjs", `open the ${VIEW}`).length,
      1,
    );
  });
  it("allows a project file that names the app", () => {
    const m = { "scripts/shots/x.mjs": { class: "project" } };
    assert.deepEqual(
      boundaryProblems(m, () => `the ${USER} ${VIEW}`),
      [],
    );
  });
  it("fails a factory file in the manifest", () => {
    const m = { "factory/a.mjs": { class: "factory" } };
    assert.equal(boundaryProblems(m, () => `the ${USER}`).length, 1);
  });
  it("passes on the repository as it is", () => {
    const real = JSON.parse(
      readFileSync(
        new URL("../../../scripts/factory/manifest.json", import.meta.url),
        "utf8",
      ),
    ).files;
    const root = new URL("../../../", import.meta.url);
    assert.deepEqual(
      boundaryProblems(real, (p) => readFileSync(new URL(p, root), "utf8"), [
        "@app/core",
      ]),
      [],
    );
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});
