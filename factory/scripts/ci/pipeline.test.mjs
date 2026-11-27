import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { assertNeutralFile } from "../checks/neutralTest.mjs";
import { doorOfFiles } from "./door.mjs";
import { callerText, factoryCi, pipelineText } from "./workflowText.mjs";

const ci = callerText();
const factory = factoryCi();
const deploy = readFileSync(".github/workflows/deploy.yml", "utf8");

function job(text, key) {
  const start = text.search(new RegExp(`^  ${key}:$`, "m"));
  assert.ok(start >= 0, `no job ${key}`);
  const rest = text.slice(start + 1);
  const next = rest.search(/^ {2}[a-z-]+:$/m);
  return next < 0 ? rest : rest.slice(0, next);
}

describe("one pipeline on main", () => {
  it("one workflow runs on a push to `main`: the full CI first, then a deploy job that needs it, so a failed check means no deploy", () => {
    assert.match(ci, /push:\n {4}branches: \[main\]/);
    const d = job(ci, "deploy");
    assert.match(d, /needs: \[checks, gate\]/);
    assert.match(
      job(factory, "report"),
      /needs:[\s\S]*typecheck[\s\S]*browser[\s\S]*audit/,
    );
    assert.match(d, /uses: \.\/\.github\/workflows\/deploy\.yml/);
  });

  it("the deploy job fails the run when the deploy fails, and the run's conclusion is the deploy result. The workflow keeps one stable name so tools that read its runs can find it", () => {
    assert.match(ci, /^name: CI and deploy$/m);
    const d = job(deploy, "deploy");
    assert.doesNotMatch(d, /continue-on-error/);
    assert.doesNotMatch(d, /\|\| true/);
    assert.match(d, /@latest deploy --prebuilt --prod/);
    assert.doesNotMatch(ci, /continue-on-error/);
  });

  it("the deploy uses the build made in the CI part of the run, with no second build step in the deploy job", () => {
    const d = job(deploy, "deploy");
    assert.match(d, /download-artifact/);
    assert.doesNotMatch(d, /@latest (?:build|pull)\b|pnpm build/);
    assert.match(d, /needs: production-build/);
    assert.match(job(deploy, "production-build"), /upload-artifact/);
  });

  it("the deploy job runs only for `main`, uses the production environment, and the post-deploy smoke check runs in the same run and fails it when the live site is wrong", () => {
    assert.match(job(ci, "deploy"), /github\.ref == 'refs\/heads\/main'/);
    assert.match(job(ci, "deploy"), /github\.event_name != 'pull_request'/);
    assert.match(job(deploy, "deploy"), /environment: production/);
    assert.match(job(deploy, "deploy"), /merge-base --is-ancestor/);
    assert.match(job(ci, "smoke"), /needs: deploy/);
  });

  it("two merges in quick succession deploy in order, and a deploy in progress is not cancelled by the next one", () => {
    assert.match(
      ci,
      /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/,
    );
    assert.match(
      job(deploy, "deploy"),
      /concurrency:\n {6}group: production-deploy\n {6}cancel-in-progress: false/,
    );
  });

  it("a documented manual run can redeploy a chosen earlier commit of `main`", () => {
    assert.match(ci, /workflow_dispatch:\n {4}inputs:\n {6}sha:/);
    assert.match(ci, /sha: \$\{\{ inputs\.sha \|\| github\.sha \}\}/);
    assert.match(
      job(ci, "deploy"),
      /sha: \$\{\{ inputs\.sha \|\| github\.sha \}\}/,
    );
    const readme = readFileSync("README.md", "utf8");
    assert.match(readme, /redeploy an earlier commit of `main`/);
    assert.match(readme, /-f sha=/);
  });

  it("no workflow, script, check or document still refers to the `release` branch, the Release or Promote workflows or the release-commit script, and the factory's rule that it never pushes `main` still holds and is tested", () => {
    const files = execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard"],
      { encoding: "utf8" },
    )
      .split("\n")
      .filter(
        (f) =>
          f &&
          /^(\.github|scripts|\.sandcastle|docs)\/|^(README|CLAUDE|GLOSSARY)\.md$/.test(
            f,
          ) &&
          !f.endsWith("pipeline.test.mjs") &&
          f !== "factory/scripts/port/incidents.test.mjs" &&
          f !== "factory/scripts/factory/next.test.mjs" &&
          !f.startsWith("scripts/shots/"),
      );
    const pattern =
      /release-commit|release\.yml|Release workflow|Promote|`release`|origin\/release|refs\/heads\/release|release branch|"release"/i;
    for (const f of files) {
      let text;
      try {
        text = readFileSync(f, "utf8");
      } catch {
        continue;
      }
      assert.doesNotMatch(text, pattern, f);
    }
  });

  it("the factory never pushes main still holds: ship refuses main", () => {
    const ship = readFileSync("factory/scripts/factory/ship.mjs", "utf8");
    assert.match(ship, /branch === "main"/);
    assert.doesNotMatch(ship, /refs\/heads\/main/);
  });

  it("the door rule still treats a change to the deploy workflow as one-way", () => {
    assert.equal(doorOfFiles([".github/workflows/deploy.yml"]).door, "one-way");
  });

  it("the factory README and `CLAUDE.md` describe the new flow in one place", () => {
    assert.match(readFileSync("CLAUDE.md", "utf8"), /CI and deploy/);
    assert.match(readFileSync("README.md", "utf8"), /CI and deploy/);
  });

  it("the incident logic reads the deploys of the single pipeline named CI and deploy", () => {
    const incidents = readFileSync(
      "factory/scripts/port/incidents-cli.mjs",
      "utf8",
    );
    assert.match(incidents, /"CI and deploy"/);
    assert.doesNotMatch(incidents, /Release|Promote/);
    const workflow = readFileSync(".github/workflows/incidents.yml", "utf8");
    assert.doesNotMatch(workflow, /workflow_run/);
    assert.match(workflow, /schedule:/);
    assert.match(pipelineText(), /incidents-cli\.mjs smoke/);
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});
