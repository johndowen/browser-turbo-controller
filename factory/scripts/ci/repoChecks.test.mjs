import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { assertNeutralFile } from "../checks/neutralTest.mjs";
import { CHECKS } from "./checks.mjs";
import { callerText, factoryCi } from "./workflowText.mjs";

const ci = factoryCi();
const caller = callerText();
const main = readFileSync(".sandcastle/main.ts", "utf8");

function job(id, text = ci) {
  const m = text.match(
    new RegExp(`\\n  ${id}:\\n([\\s\\S]*?)(?=\\n  [a-z-]+:\\n|$)`),
  );
  return m ? m[1] : null;
}

describe("repo checks in CI", () => {
  it('A test shows `.github/workflows/ci.yml` has a job named "Repo checks" that runs `pnpm check:repo` and `pnpm test:factory`, on pull requests and on pushes to `main`.', () => {
    const body = job("repo-checks");
    assert.ok(body, "job repo-checks exists");
    assert.match(body, /name: Repo checks/);
    assert.match(body, /commands\.repoChecks/);
    assert.match(body, /commands\.factoryTests/);
    assert.match(
      body,
      /\n {4}if: \$\{\{ needs\.scope\.outputs\.factory == 'true' \}\}/,
    );
    assert.match(
      caller,
      /\non:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]/,
    );
  });

  it('A test shows the "Repo checks" job is not a dependency of the deploy job or of the job the deploy waits on, so a failure in it cannot block a deploy.', () => {
    const deploy = job("deploy", caller);
    assert.match(deploy, /needs: \[checks, gate\]/);
    assert.doesNotMatch(deploy, /repo-checks/);
    assert.doesNotMatch(job("gate", caller), /repo-checks/);
    assert.doesNotMatch(job("smoke", caller), /repo-checks/);
  });

  it("A test shows every check in the CI check list is still run by `ci.yml`, so removing the loop step dropped no check from CI.", () => {
    for (const c of CHECKS) {
      const body = job(c.job);
      assert.ok(body, `job ${c.job} exists for ${c.id}`);
      assert.ok(
        body.includes(`.commands.${c.commandId} }}`),
        `${c.id}: ${c.commandId}`,
      );
    }
  });
});

describe("the loop's final steps", () => {
  it("A test shows the loop's final steps run the whole browser suite in the sandbox image and no longer run the CI check list on the host, and that no step the loop runs starts a browser on the host outside the image.", () => {
    assert.match(main, /await finalBrowserSuite\(\);/);
    assert.doesNotMatch(
      main,
      /finalCiChecks|runCiChecks|factory\/scripts\/ci\/checks/,
    );
    assert.doesNotMatch(main, /verify:pwa|pnpm shots/);
    const suite = readFileSync("factory/.sandcastle/browserSuite.ts", "utf8");
    assert.match(suite, /"docker"/);
  });

  it("A test shows a failed final browser suite still goes to a fixer agent, as before.", () => {
    assert.match(main, /runFixer: async \(failures\) =>/);
    assert.match(main, /promptPath\("browser-fix"\)/);
    assert.match(main, /if \(!result\.pass\) loopFailed = true;/);
  });
});

describe("where each check runs", () => {
  it("`pnpm check:repo` passes, and the entry in `scripts/checks/guardrails.json` or the project's owner-rules document that described the removed step is updated to say where each check now runs.", () => {
    const entries = JSON.parse(
      readFileSync("factory/scripts/checks/guardrails.json", "utf8"),
    );
    const list = Array.isArray(entries) ? entries : entries.rules;
    const entry = list.find((e) =>
      e.name.startsWith("The pull request's CI is the browser-suite gate"),
    );
    assert.match(entry.reason, /no longer runs the CI check list on the host/);
    assert.match(entry.reason, /Repo checks/);
    assert.match(entry.reason, /pre-commit/);
    assert.match(entry.reason, /merger/);
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});
