import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { factoryRel } from "../packageRoot.mjs";
import { factoryPathProblems } from "./factoryPaths.mjs";

const folder = factoryRel();
const file = `${folder}/scripts/factory/status.mjs`;
const literal = (target) => `const x = "${folder}/${target}";`;

describe("factory-no-literal-paths", () => {
  it("fails a new literal path to the factory folder", () => {
    const problems = factoryPathProblems([
      [file, literal(".sandcastle/notify.ts")],
    ]);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /status\.mjs:1/);
  });

  it("fails a literal path inside a template string or a call", () => {
    assert.equal(
      factoryPathProblems([
        [file, `run(\`node ${folder}/scripts/ci/door.mjs\`)`],
      ]).length,
      1,
    );
    assert.equal(
      factoryPathProblems([[file, `spawn(${folder}/scripts/x.mjs)`]]).length,
      1,
    );
  });

  it("passes a path built from the package root", () => {
    assert.deepEqual(
      factoryPathProblems([[file, 'factoryFile(".sandcastle/notify.ts")']]),
      [],
    );
  });

  it("leaves tests and files outside the factory folder alone", () => {
    assert.deepEqual(
      factoryPathProblems([
        [`${folder}/scripts/a.test.mjs`, literal("scripts/b.mjs")],
      ]),
      [],
    );
    assert.deepEqual(
      factoryPathProblems([[".sandcastle/main.ts", literal("scripts/b.mjs")]]),
      [],
    );
  });
});
