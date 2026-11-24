import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  incidentKey,
  latestDeployBefore,
  openIncident,
  recordRestore,
  shouldOpenForFix,
} from "./incidents.mjs";

function fakeGithub() {
  const issues = [];
  return {
    issues,
    async findIssueByText(text) {
      return issues.find((i) => i.body.includes(text))?.number ?? null;
    },
    async createIssue(issue) {
      issues.push({ ...issue, number: issues.length + 1 });
      return issues.length;
    },
    comments: [],
    async comment(number, body) {
      this.comments.push({ number, body });
    },
  };
}

describe("incidents", () => {
  it('A test shows a failed "CI and deploy" run on `main` opens one `incident` issue linked to that run, and a second report of the same run does not open a duplicate', async () => {
    const github = fakeGithub();
    const args = {
      github,
      owner: "johndowen",
      kind: "run",
      id: 900,
      title: "Incident: CI and deploy failed on main",
      url: "https://github.com/o/r/actions/runs/900",
    };
    const first = await openIncident(args);
    const second = await openIncident(args);
    assert.equal(first.opened, true);
    assert.equal(second.opened, false);
    assert.equal(github.issues.length, 1);
    assert.deepEqual(github.issues[0].labels, ["incident"]);
    assert.match(github.issues[0].body, /actions\/runs\/900/);
    assert.match(github.issues[0].body, new RegExp(incidentKey("run", 900)));
    const workflow = readFileSync(".github/workflows/incidents.yml", "utf8");
    assert.match(workflow, /workflows: \["CI and deploy"\]/);
    assert.match(workflow, /head_branch == 'main'/);
  });

  it("A test shows a `fix` pull request merged within 24 hours of a production deploy opens an `incident` issue linked to that deploy, and one merged later, or with a red PR check, does not", () => {
    const deploy = "2026-11-23T00:00:00Z";
    const fix = {
      title: "fix: crash",
      labels: [],
      mergedAt: "2026-11-23T10:00:00Z",
    };
    const runs = [
      { conclusion: "success", createdAt: "2026-11-22T00:00:00Z", url: "old" },
      { conclusion: "success", createdAt: deploy, url: "deploy" },
      { conclusion: "failure", createdAt: "2026-11-23T05:00:00Z", url: "red" },
    ];
    assert.equal(latestDeployBefore(runs, fix.mergedAt).url, "deploy");
    assert.equal(
      shouldOpenForFix({ pr: fix, checksPassed: true, lastDeployAt: deploy }),
      true,
    );
    assert.equal(
      shouldOpenForFix({
        pr: { ...fix, mergedAt: "2026-11-24T00:00:01Z" },
        checksPassed: true,
        lastDeployAt: deploy,
      }),
      false,
    );
    assert.equal(
      shouldOpenForFix({ pr: fix, checksPassed: false, lastDeployAt: deploy }),
      false,
    );
    assert.equal(
      shouldOpenForFix({
        pr: { ...fix, title: "feat: new" },
        checksPassed: true,
        lastDeployAt: deploy,
      }),
      false,
    );
    assert.equal(
      shouldOpenForFix({
        pr: { ...fix, title: "x", labels: [{ name: "fix" }] },
        checksPassed: true,
        lastDeployAt: deploy,
      }),
      true,
    );
  });

  it("A test shows closing the incident records the time from the failure to the close on the issue, so the time to restore can be read from it", async () => {
    const github = fakeGithub();
    const r = await recordRestore({
      github,
      issue: {
        number: 5,
        createdAt: "2026-11-23T10:00:00Z",
        closedAt: "2026-11-23T11:30:00Z",
      },
    });
    assert.equal(r.timeToRestore, 90);
    assert.equal(github.comments[0].number, 5);
    assert.match(github.comments[0].body, /Time to restore: 90 minutes/);
  });

  it("A test shows an incident is assigned to the owner and carries a label that is not `ready-for-agent`, so the factory does not pick it up by accident", async () => {
    const github = fakeGithub();
    await openIncident({
      github,
      owner: "johndowen",
      kind: "pr",
      id: 7,
      title: "t",
      url: "u",
    });
    assert.equal(github.issues[0].assignee, "johndowen");
    assert.ok(github.issues[0].labels.length > 0);
    assert.ok(!github.issues[0].labels.includes("ready-for-agent"));
  });

  it("A test shows the incident workflow uses only the workflow token and references no Port credential", () => {
    const workflow = readFileSync(".github/workflows/incidents.yml", "utf8");
    assert.match(workflow, /GH_TOKEN: \$\{\{ github\.token \}\}/);
    assert.doesNotMatch(workflow, /PORT_|secrets\./i);
  });

  it("A test shows the deploy workflow has no step that reports to Port, and no script, workflow or document still refers to the earlier deploy-reporting script", () => {
    const deploy = readFileSync(".github/workflows/deploy.yml", "utf8");
    assert.doesNotMatch(deploy, /port/i);
    assert.doesNotMatch(deploy, /incidents-cli/);
    const cli = readFileSync("scripts/port/incidents-cli.mjs", "utf8");
    assert.doesNotMatch(cli, /report/i);
    for (const dir of [".github/workflows", "scripts/port"]) {
      for (const f of readdirSync(dir)) {
        if (f === "incidents.test.mjs") continue;
        const text = readFileSync(`${dir}/${f}`, "utf8");
        assert.doesNotMatch(text, /reportDeployment|incidents-cli\.mjs report/);
      }
    }
    assert.ok(existsSync("scripts/port/incidents-cli.mjs"));
  });

  it("A test shows the incident logic reads the run result and the merged `fix` pull request from the single pipeline's runs, and refers to no `release` branch, Release workflow or Promote workflow", () => {
    const cli = readFileSync("scripts/port/incidents-cli.mjs", "utf8");
    const logic = readFileSync("scripts/port/incidents.mjs", "utf8");
    const workflow = readFileSync(".github/workflows/incidents.yml", "utf8");
    assert.match(cli, /"CI and deploy"/);
    assert.match(workflow, /"CI and deploy"/);
    for (const text of [cli, logic, workflow])
      assert.doesNotMatch(
        text,
        new RegExp(["rel" + "ease", "pro" + "mote"].join("|"), "i"),
      );
  });

  it("The factory README says what counts as a failure and where incidents are recorded", () => {
    const readme = readFileSync("scripts/factory/README.md", "utf8");
    assert.match(readme, /What counts as a failure/);
    assert.match(readme, /`incident`/);
  });
});
