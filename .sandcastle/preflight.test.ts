import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Facts, parseEnv, problemsFor } from "./preflight.ts";

const IMAGE = "sandcastle:example";
const healthy: Facts = {
  branch: "feature/example",
  dirty: false,
  containsOriginMain: true,
  githubToken: "ok",
  claudeAuth: true,
  docker: true,
  image: true,
};
const problems = (change: Partial<Facts>) =>
  problemsFor({ ...healthy, ...change }, IMAGE);

describe("problemsFor", () => {
  it("reports nothing when everything is in place", () => {
    assert.deepEqual(problems({}), []);
  });

  it("refuses main, release and a detached HEAD", () => {
    for (const branch of ["main", "release", ""]) {
      assert.equal(problems({ branch }).length, 1, branch);
    }
    assert.match(problems({ branch: "main" })[0] ?? "", /feature branch/);
  });

  it("reports an invalid factory filter", () => {
    assert.match(
      problems({ filterProblem: 'Invalid FACTORY_FILTER "x".' })[0] ?? "",
      /FACTORY_FILTER/,
    );
  });

  it("reports uncommitted changes", () => {
    assert.match(problems({ dirty: true })[0] ?? "", /uncommitted/);
  });

  it("reports a branch that lacks origin/main, and an unreachable origin", () => {
    assert.match(
      problems({ containsOriginMain: false })[0] ?? "",
      /git merge origin\/main/,
    );
    assert.match(
      problems({ containsOriginMain: "unknown" })[0] ?? "",
      /fetch origin/,
    );
  });

  it("explains a rejected GitHub token without needing its value", () => {
    const [line] = problems({ githubToken: "rejected" });
    assert.match(line ?? "", /rejected GH_TOKEN/);
    assert.match(line ?? "", /this clone's copy/);
  });

  it("reports a missing or unreachable GitHub token check", () => {
    assert.match(problems({ githubToken: "missing" })[0] ?? "", /missing/);
    assert.match(problems({ githubToken: "unreachable" })[0] ?? "", /network/);
  });

  it("reports missing Claude authentication", () => {
    assert.match(
      problems({ claudeAuth: false })[0] ?? "",
      /CLAUDE_CODE_OAUTH_TOKEN/,
    );
  });

  it("reports Docker down once, and does not also report the image", () => {
    const found = problems({ docker: false, image: false });
    assert.equal(found.length, 1);
    assert.match(found[0] ?? "", /Docker is not reachable/);
  });

  it("names the missing image", () => {
    assert.match(
      problems({ image: false })[0] ?? "",
      /sandcastle:example is missing/,
    );
  });

  it("reports every problem at once, one line each", () => {
    assert.equal(
      problems({ dirty: true, branch: "main", claudeAuth: false }).length,
      3,
    );
  });
});

describe("parseEnv", () => {
  it("reads values, ignores comments and blanks, and strips quotes and CRLF", () => {
    const text =
      '# note\r\nGH_TOKEN=abc\r\n\r\nCLAUDE_CODE_OAUTH_TOKEN="quoted"\nEMPTY=\n';
    assert.deepEqual(parseEnv(text), {
      GH_TOKEN: "abc",
      CLAUDE_CODE_OAUTH_TOKEN: "quoted",
      EMPTY: "",
    });
  });

  it("keeps an equals sign inside a value", () => {
    assert.equal(parseEnv("KEY=a=b").KEY, "a=b");
  });
});
