import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderProjectPrompt } from "../../.sandcastle/promptSlots.ts";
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
    const jobs = [
      ...ci.slice(ci.indexOf("\njobs:")).matchAll(/^ {2}([a-z-]+):$/gm),
    ].map((m) => m[1]);
    const listed = new Set([
      ...CHECKS.map((c) => c.job),
      "gate",
      "scope",
      "browser",
      "repo-checks",
      "deploy",
      "smoke",
    ]);
    for (const job of jobs)
      assert.ok(
        listed.has(job),
        `ci.yml job "${job}" is not in factory/scripts/ci/checks.mjs`,
      );
  });

  it("every check job runs only when the Scope job says its half changed", () => {
    for (const job of ["test", "build", "browser-shard", "repo-checks"])
      assert.match(
        jobText(job),
        /needs\.scope\.outputs\.(app|factory) == 'true'/,
        `${job} is not gated by the Scope job`,
      );
    assert.ok(jobText("scope"), "ci.yml has no scope job");
    assert.ok(jobText("gate").includes("factory/scripts/ci/scope.mjs gate"));
  });

  it("ci.yml deploys after the gate in one run and has no Release skip input", () => {
    assert.ok(!ci.includes("skip-tree-checks"));
    assert.ok(jobText("deploy").includes("gate"));
    assert.ok(jobText("smoke").includes("deploy"));
  });

  it("ci.yml has a repo-checks job that the gate does not wait for", () => {
    assert.ok(jobText("repo-checks"), "ci.yml has no job repo-checks");
    assert.ok(!jobText("gate").includes("repo-checks"));
  });

  it("the gate waits for every check", () => {
    const gate = jobText("gate");
    for (const c of CHECKS)
      assert.ok(gate.includes(c.job), `gate misses ${c.job}`);
  });

  it("the merger does not rerun the full serial CI, the verify script does", () => {
    const merge = renderProjectPrompt("merge");
    assert.ok(merge.includes("Never run `pnpm ci:all`"));
    assert.ok(!/run `pnpm ci:all` once/.test(merge));
    assert.ok(
      readFileSync(
        "factory/scripts/factory/verify-export.mjs",
        "utf8",
      ).includes("pnpm ci:all"),
    );
  });
});
