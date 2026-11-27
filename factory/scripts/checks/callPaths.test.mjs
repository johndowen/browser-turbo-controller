import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CALLER_FILES, callPathProblems } from "./callPaths.mjs";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "../../..");
const exists = (p) => existsSync(join(root, p));

describe("callPathProblems", () => {
  it("fails a call that names a path that is missing", () => {
    const text = "run(`node factory/scripts/factory/gone.mjs`)";
    const out = callPathProblems(".sandcastle/main.ts", text, () => false);
    assert.equal(out.length, 1);
    assert.match(out[0], /factory\/scripts\/factory\/gone\.mjs/);
  });

  it("passes a path that exists, from the root or relative to the file", () => {
    const here = (p) => p === "factory/scripts/a.mjs";
    assert.deepEqual(
      callPathProblems("x.ts", "node factory/scripts/a.mjs", here),
      [],
    );
    assert.deepEqual(
      callPathProblems(
        "factory/.sandcastle/p.ts",
        'import "../scripts/a.mjs"',
        here,
      ),
      [],
    );
  });

  it("ignores the local-only settings files", () => {
    assert.deepEqual(
      callPathProblems("x.ts", '"factory/.sandcastle/.env"', () => false),
      [],
    );
  });
});

describe("paths the loop, supervisor and install hook call", () => {
  for (const file of CALLER_FILES) {
    it(`${file} calls only paths that exist in the checkout`, () => {
      assert.ok(exists(file), `${file} is missing`);
      assert.deepEqual(
        callPathProblems(file, readFileSync(join(root, file), "utf8"), exists),
        [],
      );
    });
  }
});
