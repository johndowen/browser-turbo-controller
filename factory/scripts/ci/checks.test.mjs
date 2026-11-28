import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FIXTURE_PROJECT } from "../factory/tree-test.mjs";
import { CHECKS } from "./checks.mjs";
import { callerText, factoryCi } from "./workflowText.mjs";

const ci = factoryCi();

function jobText(key, text = ci) {
  const start = text.search(new RegExp(`^  ${key}:$`, "m"));
  if (start < 0) return null;
  const rest = text.slice(start + 1);
  const next = rest.search(/^ {2}[a-z-]+:$/m);
  return next < 0 ? rest : rest.slice(0, next);
}

describe("CI and the shared check list", () => {
  for (const check of CHECKS) {
    it(`${check.name} runs the config command ci.commands.${check.commandId} in the ${check.job} job, not text in the workflow`, () => {
      const job = jobText(check.job);
      assert.ok(job, `factory-ci.yml has no job ${check.job}`);
      assert.ok(
        job.includes(`.commands.${check.commandId} }}`),
        `${check.job} does not run the config command ${check.commandId}`,
      );
      assert.ok(
        !job.includes(check.command),
        `${check.job} spells out ${check.command}`,
      );
      for (const [k, v] of Object.entries(check.env ?? {}))
        if (check.id !== "build")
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
    const callerJobs = [
      ...callerText()
        .slice(callerText().indexOf("\njobs:"))
        .matchAll(/^ {2}([a-z-]+):$/gm),
    ].map((m) => m[1]);
    assert.deepEqual(callerJobs, ["checks", "gate", "deploy", "smoke"]);
    const listed = new Set([
      ...CHECKS.map((c) => c.job),
      "config",
      "scope",
      "browser",
      "repo-checks",
      "report",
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
        /needs\.scope\.outputs\.(app|factory|browser) == 'true'/,
        `${job} is not gated by the Scope job`,
      );
    assert.match(
      jobText("browser-shard"),
      /needs\.scope\.outputs\.browser == 'true'/,
      "browser-shard is not gated by the browser scope output",
    );
    assert.ok(jobText("scope"), "ci.yml has no scope job");
    assert.ok(
      jobText("gate", callerText()).includes(
        `"$FACTORY_DIR/scripts/ci/scope.mjs" gate`,
      ),
    );
  });

  it("ci.yml deploys after the gate in one run and has no Release skip input", () => {
    assert.ok(!ci.includes("skip-tree-checks"));
    assert.ok(jobText("deploy", callerText()).includes("gate"));
    assert.ok(jobText("smoke", callerText()).includes("deploy"));
  });

  it("ci.yml has a repo-checks job that the gate does not wait for", () => {
    assert.ok(jobText("repo-checks"), "ci.yml has no job repo-checks");
    assert.ok(!jobText("report").includes("repo-checks"));
    assert.ok(!jobText("gate", callerText()).includes("repo-checks"));
  });

  it("the gate waits for every check", () => {
    const gate = jobText("report");
    for (const c of CHECKS)
      assert.ok(gate.includes(c.job), `gate misses ${c.job}`);
  });
});

it("stands alone: the tree tests run against a shipped fixture project", () => {
  assert.equal(FIXTURE_PROJECT, "factory/fixture-project");
});
