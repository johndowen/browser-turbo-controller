import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  incidentKey,
  openIncident,
  recordRestore,
  reportDeployment,
  shouldOpenForFix,
} from "./incidents.mjs";

const creds = { PORT_CLIENT_ID: "id-123", PORT_CLIENT_SECRET: "secret-456" };

function fakeFetch(calls) {
  return async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/auth/access_token"))
      return { ok: true, json: async () => ({ accessToken: "t" }) };
    return { ok: true, status: 200, json: async () => ({}) };
  };
}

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
  };
}

describe("incidents", () => {
  it("A test shows the deploy workflow reports each production deploy's real result (success or failure) to Port on the deployment Port already created for that merge, and does not create a second one", async () => {
    const workflow = readFileSync(".github/workflows/deploy.yml", "utf8");
    assert.match(workflow, /if: always\(\)/);
    assert.match(workflow, /job\.status/);
    for (const result of ["success", "failure"]) {
      const calls = [];
      await reportDeployment({
        env: creds,
        deployment: "42",
        result,
        fetchImpl: fakeFetch(calls),
        log: () => {},
      });
      const writes = calls.filter((c) => !c.url.endsWith("/access_token"));
      assert.equal(writes.length, 1);
      assert.equal(writes[0].init.method, "PATCH");
      assert.match(writes[0].url, /entities\/42$/);
      assert.equal(JSON.parse(writes[0].init.body).properties.status, result);
    }
  });

  it("A test shows missing Port credentials make that step skip with one notice and never fail the deploy, and no credential appears in logs", async () => {
    const lines = [];
    const calls = [];
    const r = await reportDeployment({
      env: {},
      deployment: "42",
      result: "success",
      fetchImpl: fakeFetch(calls),
      log: (m) => lines.push(m),
    });
    assert.equal(r.reported, false);
    assert.equal(lines.length, 1);
    assert.equal(calls.length, 0);
    const failing = [];
    await reportDeployment({
      env: creds,
      deployment: "42",
      result: "success",
      fetchImpl: async () => {
        throw new Error("boom id-123 secret-456");
      },
      log: (m) => failing.push(m),
    });
    assert.equal(failing.length, 1);
    assert.doesNotMatch(failing.join(), /id-123|secret-456/);
  });

  it("A test shows a failed Release or deploy run on `main` opens one `incident` issue linked to that deployment, and a second failure of the same run does not open a duplicate", async () => {
    const github = fakeGithub();
    const args = {
      github,
      owner: "johndowen",
      kind: "run",
      id: 900,
      title: "Incident: Release failed on main",
      deployment: "42",
    };
    const first = await openIncident(args);
    const second = await openIncident(args);
    assert.equal(first.opened, true);
    assert.equal(second.opened, false);
    assert.equal(github.issues.length, 1);
    assert.deepEqual(github.issues[0].labels, ["incident"]);
    assert.match(github.issues[0].body, /Deployment: 42/);
    assert.match(github.issues[0].body, new RegExp(incidentKey("run", 900)));
    const workflow = readFileSync(".github/workflows/incidents.yml", "utf8");
    assert.match(workflow, /workflows: \[Release, Deploy\]/);
    assert.match(workflow, /head_branch == 'main'/);
  });

  it("A test shows a `fix` pull request merged within 24 hours of a production deploy opens an `incident` issue linked to that deployment, and one merged later or with a red PR check does not", () => {
    const deploy = "2026-11-23T00:00:00Z";
    const fix = {
      title: "fix: crash",
      labels: [],
      mergedAt: "2026-11-23T10:00:00Z",
    };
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

  it("A test shows closing the incident records the time from the failure to the close as the time to restore, and Port shows it", async () => {
    const calls = [];
    const { createClient } = await import("./client.mjs");
    const client = createClient(creds, fakeFetch(calls));
    const r = await recordRestore({
      client,
      issue: {
        body: "Deployment: 42\n",
        createdAt: "2026-11-23T10:00:00Z",
        closedAt: "2026-11-23T11:30:00Z",
      },
    });
    assert.equal(r.timeToRestore, 90);
    const write = calls.find((c) => c.init?.method === "PATCH");
    assert.match(write.url, /entities\/42$/);
    assert.equal(JSON.parse(write.init.body).properties.timeToRestore, 90);
  });

  it("A test shows an incident is assigned to the owner and carries a label that is not `ready-for-agent`, so the factory does not pick it up by accident", async () => {
    const github = fakeGithub();
    await openIncident({
      github,
      owner: "johndowen",
      kind: "pr",
      id: 7,
      title: "t",
      deployment: "1",
    });
    assert.equal(github.issues[0].assignee, "johndowen");
    assert.ok(github.issues[0].labels.length > 0);
    assert.ok(!github.issues[0].labels.includes("ready-for-agent"));
  });

  it("The factory README says what counts as a failure and where incidents are recorded", () => {
    const readme = readFileSync("scripts/factory/README.md", "utf8");
    assert.match(readme, /What counts as a failure/);
    assert.match(readme, /`incident`/);
  });
});
