import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "yaml";

const dir = ".github/workflows";
const load = (f) => parse(readFileSync(`${dir}/${f}`, "utf8"));
const ci = load("ci.yml");
const PROD = ["production-build", "deploy", "smoke"];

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

describe("925 the deploy of a promoted commit reuses its pull request's checks", () => {
  it("925-S1 both dispatching jobs pass promoted=true and ci.yml declares the input", () => {
    for (const [name, jobs] of [
      ["ci.yml", ci.jobs],
      ["approval.yml", load("approval.yml").jobs],
    ]) {
      const job = dispatcher(jobs);
      assert.ok(job, `${name} dispatches`);
      assert.match(JSON.stringify(job[1].steps), /-f promoted=true/, name);
    }
    assert.ok(ci.on.workflow_dispatch.inputs.promoted, "promoted input");
  });

  it("925-S2 with promoted true the checks are skipped and the production build still runs", () => {
    const checksIf = String(ci.jobs.checks.if);
    assert.match(checksIf, /promoted/);
    assert.match(checksIf, /pull_request|!= 'workflow_dispatch'/);
    const buildIf = String(ci.jobs["production-build"].if);
    assert.match(buildIf, /!cancelled\(\)/);
    assert.match(buildIf, /needs\.checks\.result != 'failure'/);
    assert.match(buildIf, /needs\.checks\.result != 'cancelled'/);
  });

  it("925-S3 without promoted the checks run and the build waits for them", () => {
    assert.match(String(ci.jobs.checks.if), /inputs\.promoted/);
    assert.match(
      String(ci.jobs.checks.if),
      /!= true|== false|!inputs\.promoted/,
    );
    assert.ok([].concat(ci.jobs["production-build"].needs).includes("checks"));
    assert.ok([].concat(ci.jobs.deploy.needs).includes("checks"));
  });

  it("925-S4 the deploy refuses a sha that is not on main", () => {
    const steps = ci.jobs.deploy.steps.map((s) => s.run ?? "").join("\n");
    assert.match(steps, /merge-base --is-ancestor "\$COMMIT" origin\/main/);
  });

  it("925-S5 build, deploy and smoke run only in a workflow_dispatch run", () => {
    for (const name of PROD)
      assert.match(
        String(ci.jobs[name].if),
        /github\.event_name == 'workflow_dispatch'/,
        name,
      );
  });
});
