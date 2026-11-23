import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { CHECKS } from "./checks.mjs";

const ci = readFileSync(".github/workflows/ci.yml", "utf8");

function jobText(key) {
  const start = ci.search(new RegExp(`^  ${key}:$`, "m"));
  if (start < 0) return null;
  const rest = ci.slice(start + 1);
  const next = rest.search(/^ {2}[a-z-]+:$/m);
  return next < 0 ? rest : rest.slice(0, next);
}

describe("CI and the shared check list", () => {
  for (const check of CHECKS) {
    it(`${check.name} runs "${check.command}" in the ${check.job} job`, () => {
      const job = jobText(check.job);
      assert.ok(job, `ci.yml has no job ${check.job}`);
      assert.ok(
        job.includes(`run: ${check.command}`),
        `${check.job} does not run: ${check.command}`,
      );
      for (const [k, v] of Object.entries(check.env ?? {}))
        assert.ok(
          job.includes(`${k}: ${JSON.stringify(v)}`) ||
            job.includes(`${k}: ${v}`),
          `${check.job} lacks env ${k}`,
        );
    });
  }

  it("every gating job in ci.yml is in the list, so a new job cannot skip the factory", () => {
    const jobs = [...ci.matchAll(/^ {2}([a-z-]+):$/gm)].map((m) => m[1]);
    const listed = new Set([...CHECKS.map((c) => c.job), "gate", "browser"]);
    for (const job of jobs)
      assert.ok(
        listed.has(job),
        `ci.yml job "${job}" is not in scripts/ci/checks.mjs`,
      );
  });

  it("only checks that depend on the tree alone may be skipped by Release", () => {
    const text = jobText("audit") + jobText("secrets");
    assert.ok(!text.includes("skip-tree-checks"));
    for (const c of CHECKS.filter((c) => c.treeOnly))
      assert.ok(
        jobText(c.job).includes(
          "if: " + "$" + "{{ !inputs.skip-tree-checks }}",
        ),
        `${c.job} must be skippable by Release`,
      );
  });

  it("the gate waits for every check", () => {
    const gate = jobText("gate");
    for (const c of CHECKS)
      assert.ok(gate.includes(c.job), `gate misses ${c.job}`);
  });

  it("the merger does not rerun the full serial CI, the verify script does", () => {
    const merge = readFileSync(".sandcastle/merge-prompt.md", "utf8");
    assert.ok(merge.includes("Never run `pnpm ci:all`"));
    assert.ok(!/run `pnpm ci:all` once/.test(merge));
    assert.ok(
      readFileSync("scripts/factory/verify.mjs", "utf8").includes(
        "pnpm ci:all",
      ),
    );
  });
});
