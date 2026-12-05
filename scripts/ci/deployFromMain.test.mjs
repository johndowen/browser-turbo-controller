import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "yaml";

const dir = ".github/workflows";
const load = (f) => parse(readFileSync(`${dir}/${f}`, "utf8"));
const ci = load("ci.yml");
const PROD = ["production-build", "deploy", "smoke"];
const RUNNER = `\${{ vars.FACTORY_RUNNER || 'ubuntu-latest' }}`;

const dispatcher = (jobsObj) =>
  Object.entries(jobsObj).find(([, j]) =>
    (j.steps ?? []).some(
      (s) =>
        /gh workflow run/.test(s.run ?? "") &&
        /ci\.yml/.test(s.run) &&
        /--ref main/.test(s.run) &&
        /sha=/.test(s.run),
    ),
  );

describe("923-S1 a CI-promoted pull request starts a dispatch on main", () => {
  it("923-S1 ci.yml has a job that dispatches ci.yml on main with the merge commit as sha and actions: write", () => {
    const job = dispatcher(ci.jobs);
    assert.ok(
      job,
      "ci.yml has a job running `gh workflow run ci.yml --ref main -f sha=...`",
    );
    assert.equal(job[1].permissions?.actions, "write");
    assert.match(String(job[1].if), /promoted/);
    assert.match(JSON.stringify(job[1]), /needs\.checks\.outputs\.sha/);
  });
});

describe("923-S2 an approval-promoted pull request starts a dispatch on main", () => {
  it("923-S2 approval.yml dispatches ci.yml on main with the merge commit as sha", () => {
    const job = dispatcher(load("approval.yml").jobs);
    assert.ok(job, "approval.yml dispatches ci.yml on main");
    assert.equal(job[1].permissions?.actions, "write");
    assert.match(String(job[1].if), /promoted/);
    assert.match(JSON.stringify(job[1]), /needs\.approve\.outputs\.sha/);
  });
});

describe("923-S3 production jobs run only on workflow_dispatch", () => {
  it("923-S3 build, deploy and smoke require a workflow_dispatch run", () => {
    for (const name of PROD) {
      assert.ok(ci.jobs[name], `${name} exists`);
      assert.match(
        String(ci.jobs[name].if),
        /github\.event_name == 'workflow_dispatch'/,
        name,
      );
      assert.doesNotMatch(String(ci.jobs[name].if), /promoted/, name);
    }
  });
});

describe("919-S4 every job runs on the factory runner", () => {
  it("919-S4 every non-reusable job in every workflow uses FACTORY_RUNNER", () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".yml"))) {
      for (const [name, job] of Object.entries(load(f).jobs)) {
        if (job.uses) continue;
        assert.equal(job["runs-on"], RUNNER, `${f}:${name}`);
      }
    }
  });
});
