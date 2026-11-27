import assert from "node:assert/strict";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  factoryFile,
  factoryRel,
  packageRoot,
  projectFile,
} from "./packageRoot.mjs";

const ENGINE = fileURLToPath(new URL("..", import.meta.url));
const REPO = fileURLToPath(new URL("../..", import.meta.url));
const SOURCE = /\.(?:mjs|ts|sh)$/;
const LITERAL = new RegExp(
  `["'\`\\s(](?:\\./)?${relative(REPO, ENGINE)}/(?:\\.sandcastle|scripts)/`,
);

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules") return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return SOURCE.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("package root helper", () => {
  it("finds the factory's own files from the package root, not the working directory", () => {
    assert.equal(packageRoot(), ENGINE.replace(/\/$/, ""));
    assert.equal(
      factoryFile(".sandcastle/notify.ts"),
      join(ENGINE, ".sandcastle/notify.ts"),
    );
  });

  it("finds the project's files from the working directory", () => {
    assert.equal(
      projectFile("factory.settings.json"),
      join(process.cwd(), "factory.settings.json"),
    );
  });

  it("names a factory file relative to the working directory", () => {
    assert.equal(
      factoryRel("scripts/ci/door.mjs"),
      relative(process.cwd(), join(ENGINE, "scripts/ci/door.mjs")),
    );
  });

  it("follows the package to a different folder", () => {
    const dir = mkdtempSync(join(tmpdir(), "stand-in-"));
    const moved = join(dir, "installed");
    mkdirSync(join(moved, "scripts"), { recursive: true });
    cpSync(
      join(ENGINE, "scripts/packageRoot.mjs"),
      join(moved, "scripts/packageRoot.mjs"),
    );
    symlinkSync(join(REPO, "node_modules"), join(dir, "node_modules"));
    const text = readFileSync(join(moved, "scripts/packageRoot.mjs"), "utf8");
    assert.match(text, /import\.meta\.url/);
    return import(join(moved, "scripts/packageRoot.mjs")).then((helper) => {
      assert.equal(helper.packageRoot(), moved);
      assert.equal(helper.factoryFile("a/b.ts"), join(moved, "a/b.ts"));
    });
  });

  it("no engine file contains a literal path to another engine file", () => {
    const offenders = sourceFiles(ENGINE).filter((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .some((l) => LITERAL.test(l) && !/^\s*(?:\/\/|\*|#)/.test(l)),
    );
    assert.deepEqual(
      offenders.map((f) => relative(REPO, f)),
      [],
    );
  });
});
