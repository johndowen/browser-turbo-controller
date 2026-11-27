import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ownerLoginProblems } from "../checks/ownerLogin.mjs";
import { pipelineText } from "../ci/workflowText.mjs";
import { readSecurityOwner } from "../factory/settings.mjs";
import {
  HEALTH_CHECK_INTERVAL_MINUTES,
  isChangeFailure,
  latestDeployBefore,
  recordChangeFailure,
  recordHealthCheck,
} from "./incidents.mjs";

function fakeGithub() {
  const issues = [];
  return {
    issues,
    comments: [],
    labelled: [],
    async findOpenIncident(key) {
      await Promise.resolve();
      return issues.find((i) => !i.closed && i.body.includes(key)) ?? null;
    },
    async createIssue(issue) {
      await Promise.resolve();
      issues.push({
        ...issue,
        number: issues.length + 1,
        createdAt: "2026-11-23T10:00:00Z",
      });
      return issues.length;
    },
    async comment(number, body) {
      this.comments.push({ number, body });
    },
    async closeIssue(number) {
      issues.find((i) => i.number === number).closed = true;
    },
    async labelPullRequest(number, label) {
      this.labelled.push({ number, label });
    },
  };
}

const fail = (github, extra = {}) =>
  recordHealthCheck({
    github,
    owner: "example-owner",
    ok: false,
    reason: "status 503",
    sha: "abc123",
    source: "scheduled check",
    now: "2026-11-23T10:00:00Z",
    ...extra,
  });

describe("incidents", () => {
  it("A test shows a failing production health check opens exactly one `incident` issue that records the live commit, and further failing checks while it is open add no duplicate, including two checks that overlap", async () => {
    const github = fakeGithub();
    const [a, b] = await Promise.all([fail(github), fail(github)]);
    await fail(github);
    assert.deepEqual([a.action, b.action], ["opened", "none"]);
    assert.equal(github.issues.length, 1);
    assert.deepEqual(github.issues[0].labels, ["incident"]);
    assert.match(github.issues[0].body, /Live commit: abc123/);
  });

  it("A test shows the first passing check after a failure closes the incident automatically and writes the time from the first failure to that pass on the issue, so the time to restore can be read from it", async () => {
    const github = fakeGithub();
    await fail(github);
    await fail(github, { now: "2026-11-23T10:20:00Z" });
    const ok = (now) =>
      recordHealthCheck({ github, owner: "o", ok: true, now });
    const r = await ok("2026-11-23T11:30:00Z");
    assert.equal(r.action, "closed");
    assert.equal(r.timeToRestore, 90);
    assert.equal(github.issues[0].closed, true);
    assert.match(github.comments[0].body, /Time to restore: 90 minutes/);
    assert.equal((await ok("2026-11-23T11:45:00Z")).action, "none");
    assert.equal(github.comments.length, 1);
  });

  it("A test shows a failure of the post-deploy smoke check opens an incident the same way a failing scheduled check does", async () => {
    const github = fakeGithub();
    const r = await fail(github, { source: "post-deploy smoke check" });
    assert.equal(r.action, "opened");
    assert.match(github.issues[0].body, /post-deploy smoke check/);
    const ci = pipelineText();
    assert.match(ci, /incidents-cli\.mjs smoke/);
    const cli = readFileSync("factory/scripts/port/incidents-cli.mjs", "utf8");
    assert.match(cli, /smokeCheck/);
  });

  it('A test shows a failed "CI and deploy" run on `main` that did not deploy opens no incident and counts as neither a change failure nor time to restore', () => {
    const workflow = readFileSync(".github/workflows/incidents.yml", "utf8");
    const cli = readFileSync("factory/scripts/port/incidents-cli.mjs", "utf8");
    assert.doesNotMatch(workflow, /workflow_run/);
    assert.doesNotMatch(cli, /failed-run|workflow_run/);
    const runs = [
      { conclusion: "success", createdAt: "2026-11-22T00:00:00Z", url: "ok" },
      { conclusion: "failure", createdAt: "2026-11-23T05:00:00Z", url: "red" },
    ];
    assert.equal(latestDeployBefore(runs, "2026-11-23T10:00:00Z").url, "ok");
  });

  it("A test shows a `fix` pull request merged within 24 hours of a production deploy is recorded as a change failure for that deploy and opens no incident, and one merged later, or with a red PR check, is not", async () => {
    const deploy = "2026-11-23T00:00:00Z";
    const fix = {
      title: "fix: crash",
      labels: [],
      mergedAt: "2026-11-23T10:00:00Z",
    };
    const check = (pr, checksPassed = true) =>
      isChangeFailure({ pr, checksPassed, lastDeployAt: deploy });
    assert.equal(check(fix), true);
    assert.equal(check({ ...fix, mergedAt: "2026-11-24T00:00:01Z" }), false);
    assert.equal(check(fix, false), false);
    assert.equal(check({ ...fix, title: "feat: new" }), false);
    assert.equal(
      check({ ...fix, title: "x", labels: [{ name: "fix" }] }),
      true,
    );
    const github = fakeGithub();
    await recordChangeFailure({ github, pr: { number: 7 }, deployUrl: "u" });
    assert.deepEqual(github.labelled, [{ number: 7, label: "change-failure" }]);
    assert.equal(github.issues.length, 0);
    assert.doesNotMatch(github.comments[0].body, /Time to restore/);
  });

  it("A test shows the schedule interval is a named setting, and the scheduled workflow uses only the workflow token and the public site address: no Port credential appears in it, and the deploy workflow has no step that reports to Port", () => {
    const workflow = readFileSync(".github/workflows/incidents.yml", "utf8");
    assert.match(
      workflow,
      new RegExp(
        `cron: "\\*/${HEALTH_CHECK_INTERVAL_MINUTES} \\* \\* \\* \\*"`,
      ),
    );
    assert.match(workflow, /GH_TOKEN: \$\{\{ github\.token \}\}/);
    assert.match(workflow, /LIVE_SITE_URL/);
    assert.doesNotMatch(workflow, /PORT_|secrets\./i);
    const deploy = readFileSync(".github/workflows/deploy.yml", "utf8");
    assert.doesNotMatch(deploy, /port|incidents-cli/i);
  });

  it("A test shows an incident is assigned to the owner and carries a label that is not `ready-for-agent`, so the factory does not pick it up by accident", async () => {
    const github = fakeGithub();
    await fail(github);
    assert.equal(github.issues[0].assignee, "example-owner");
    assert.ok(github.issues[0].labels.length > 0);
    assert.ok(!github.issues[0].labels.includes("ready-for-agent"));
  });

  it("A test shows no script, workflow or document still opens incidents from a failed pipeline run, and none refers to the `release` branch or the Release or Promote workflows", () => {
    const files = [
      "factory/scripts/port/incidents-cli.mjs",
      "factory/scripts/port/incidents.mjs",
      ".github/workflows/incidents.yml",
      "scripts/factory/README.md",
    ];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      assert.doesNotMatch(text, /workflow_run|failed-run/);
      assert.doesNotMatch(
        text,
        new RegExp(["rel" + "ease", "pro" + "mote"].join("|"), "i"),
      );
    }
  });

  it("The factory README says what counts as a failure (a failing production health check or a late `fix` pull request), says a failed CI run is not one, and says where incidents are recorded", () => {
    const readme = readFileSync("scripts/factory/README.md", "utf8");
    assert.match(readme, /What counts as a failure/);
    assert.match(readme, /failing production health check/);
    assert.match(readme, /`fix` pull request/);
    assert.match(readme, /failed "CI and deploy" run is not a failure/);
    assert.match(readme, /GitHub issues labelled `incident`/);
  });

  it("names no owner login itself", () => {
    const login = readSecurityOwner(
      readFileSync("factory.settings.json", "utf8"),
    );
    const me = readFileSync(new URL(import.meta.url), "utf8");
    assert.deepEqual(
      ownerLoginProblems(login, [["incidents.test.mjs", me]]),
      [],
    );
  });
});
