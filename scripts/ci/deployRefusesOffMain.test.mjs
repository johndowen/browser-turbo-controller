import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "yaml";

const ci = parse(readFileSync(".github/workflows/ci.yml", "utf8"));

describe("919-S3 a sha not on main is refused", () => {
  it("919-S3 deploy checks the commit is an ancestor of origin/main", () => {
    const steps = ci.jobs.deploy.steps.map((s) => s.run ?? "").join("\n");
    assert.match(steps, /merge-base --is-ancestor "\$COMMIT" origin\/main/);
  });
});
