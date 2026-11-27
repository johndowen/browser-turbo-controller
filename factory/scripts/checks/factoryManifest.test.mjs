import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  factoryManifestProblems,
  manifestProblems,
  manifestTable,
  readmeProblems,
} from "./factoryManifest.mjs";

const read = () => "plain";

describe("factory manifest", () => {
  it("passes for the real repository", () => {
    assert.deepEqual(factoryManifestProblems(), []);
  });
  it("fails a new file in a factory area with no class", () => {
    const found = manifestProblems({ files: {} }, [".sandcastle/new.ts"], read);
    assert.equal(found.length, 1);
    assert.match(found[0], /no class/);
  });
  it("ignores files outside the factory areas", () => {
    assert.deepEqual(manifestProblems({ files: {} }, ["src/a.ts"], read), []);
  });
  it("fails an entry naming a file that no longer exists", () => {
    const m = { files: { "scripts/gone.mjs": { class: "factory" } } };
    assert.match(manifestProblems(m, [], read)[0], /no longer exists/);
  });
  it("fails a class that is not exactly one of the three", () => {
    const m = { files: { "scripts/a.mjs": { class: "both" } } };
    assert.match(
      manifestProblems(m, ["scripts/a.mjs"], read)[0],
      /exactly one/,
    );
  });
  it("fails a split file with no reason", () => {
    const m = { files: { "scripts/a.mjs": { class: "split", reason: " " } } };
    assert.match(manifestProblems(m, ["scripts/a.mjs"], read)[0], /no reason/);
  });
  it("fails a factory file that names the app it sits in", () => {
    const m = { files: { "scripts/a.mjs": { class: "factory" } } };
    for (const text of [
      `the ${"Ri"}der`,
      `each ${"scr"}een`,
      ["browser", "turbo", "controller"].join("-"),
    ]) {
      assert.match(
        manifestProblems(m, ["scripts/a.mjs"], () => text)[0],
        /classed factory/,
      );
    }
  });
  it("accepts such a file as split or project", () => {
    const m = {
      files: {
        "scripts/a.mjs": { class: "split", reason: "x" },
        "scripts/b.mjs": { class: "project" },
      },
    };
    assert.deepEqual(
      manifestProblems(
        m,
        ["scripts/a.mjs", "scripts/b.mjs"],
        () => `${"Ri"}der`,
      ),
      [],
    );
  });
  it("renders a table grouped by class and checks the README holds it", () => {
    const m = { files: { "scripts/a.mjs": { class: "factory", reason: "r" } } };
    const table = manifestTable(m);
    assert.match(table, /#### factory \(1\)[\s\S]*#### project \(0\)/);
    const readme = `x\n<!-- factory-manifest:start -->\n${table}\n<!-- factory-manifest:end -->`;
    assert.deepEqual(readmeProblems(readme, m), []);
    assert.equal(readmeProblems("x", m).length, 1);
    assert.equal(readmeProblems(readme.replace("r |", "q |"), m).length, 1);
  });
  it("shows the real README carries the table", () => {
    assert.match(
      readFileSync("scripts/factory/README.md", "utf8"),
      /#### split \(\d+\)/,
    );
  });
});
