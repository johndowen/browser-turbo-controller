import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type Facts,
  parseEnv,
  pinnedPnpm,
  problemsFor,
  repoSlug,
} from "./preflight.ts";

const IMAGE = "sandcastle:example";
const healthy: Facts = {
  branch: "feature/example",
  dirty: false,
  containsOriginMain: true,
  githubToken: "ok",
  claudeAuth: true,
  sandbox: "docker",
  docker: true,
  image: true,
};
const problems = (change: Partial<Facts>) =>
  problemsFor({ ...healthy, ...change }, IMAGE);
const healthySeatbelt: Partial<Facts> = {
  sandbox: "seatbelt",
  docker: undefined,
  image: undefined,
  nativeSandbox: null,
  missingTools: [],
  playwrightBrowsers: null,
};

describe("problemsFor main checkout copy", () => {
  it("names the main checkout's .env and the link command when a token is missing", () => {
    const [message] = problems({
      githubToken: "missing",
      mainEnvPath: "/main/.sandcastle/.env",
    });
    assert.match(message ?? "", /\/main\/\.sandcastle\/\.env/);
    assert.match(
      message ?? "",
      /ln -sf \/main\/\.sandcastle\/\.env \.sandcastle\/\.env/,
    );
    const [auth] = problems({
      claudeAuth: false,
      mainEnvPath: "/main/.sandcastle/.env",
    });
    assert.match(auth ?? "", /ln -sf/);
  });

  it("gives no link advice when the main checkout has nothing to offer", () => {
    assert.doesNotMatch(
      problems({ githubToken: "missing" })[0] ?? "",
      /ln -sf/,
    );
  });
});

describe("problemsFor", () => {
  it("reports nothing when everything is in place", () => {
    assert.deepEqual(problems({}), []);
  });

  it("refuses main and a detached HEAD", () => {
    for (const branch of ["main", ""]) {
      assert.equal(problems({ branch }).length, 1, branch);
    }
    assert.match(problems({ branch: "main" })[0] ?? "", /feature branch/);
    assert.deepEqual(problems({ branch: ["rel", "ease"].join("") }), []);
  });

  it("reports an invalid factory filter", () => {
    assert.match(
      problems({ filterProblem: 'Invalid FACTORY_FILTER "x".' })[0] ?? "",
      /FACTORY_FILTER/,
    );
  });

  it("reports a filter that disagrees with the branch", () => {
    assert.match(
      problems({ laneProblem: "could match security tickets" })[0] ?? "",
      /security/,
    );
  });

  it("reports a branch with no grouped tickets or a ticket grouped elsewhere too", () => {
    assert.match(
      problems({
        groupingProblems: ["No ticket is grouped to this branch"],
      })[0] ?? "",
      /grouped/,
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

  it("says the image needs rebuilding when it has no gitleaks", () => {
    assert.match(
      problems({ imageHasGitleaks: false })[0] ?? "",
      /no gitleaks.*Rebuild it/,
    );
  });

  it("reports every problem at once, one line each", () => {
    assert.equal(
      problems({ dirty: true, branch: "main", claudeAuth: false }).length,
      3,
    );
  });

  it("explains a token that cannot read this repo's issues", () => {
    const [line] = problems({
      githubToken: "no-repo-access",
      repo: "owner/repo",
    });
    assert.match(line ?? "", /owner\/repo/);
    assert.match(line ?? "", /classic token with the repo scope/);
  });

  it("reports an invalid sandbox choice", () => {
    const [line] = problems({
      sandbox: { error: 'Invalid FACTORY_SANDBOX "x".' },
    });
    assert.match(line ?? "", /FACTORY_SANDBOX/);
  });

  it("asks nothing of Docker when the sandbox is seatbelt", () => {
    assert.deepEqual(problems(healthySeatbelt), []);
  });

  it("passes on a native sandbox that cannot start, with its fix", () => {
    const [line] = problems({
      ...healthySeatbelt,
      nativeSandbox: "The seatbelt sandbox cannot start: nested. Fix: x",
    });
    assert.match(line ?? "", /seatbelt sandbox cannot start/);
  });

  it("stops with a line saying what to change when the temp path is too long", () => {
    const [line] = problems({
      ...healthySeatbelt,
      tmpProblem: "The temp path /x is too long. Set TMPDIR to a short folder.",
    });
    assert.match(line ?? "", /Set TMPDIR/);
  });

  it("names the host tools a native sandbox is missing", () => {
    const [line] = problems({
      ...healthySeatbelt,
      missingTools: ["claude", "jq"],
    });
    assert.match(line ?? "", /claude, jq/);
  });

  it("asks for corepack when the pnpm on PATH is not the pinned one", () => {
    const [line] = problems({
      ...healthySeatbelt,
      pnpm: { found: "12.18.0", pinned: "10.7.0" },
    });
    assert.match(line ?? "", /12\.18\.0/);
    assert.match(line ?? "", /corepack enable pnpm/);
  });

  it("reports missing Playwright browsers on a native sandbox", () => {
    const [line] = problems({
      ...healthySeatbelt,
      playwrightBrowsers: "/home/x/.cache/ms-playwright",
    });
    assert.match(line ?? "", /playwright install chromium/);
  });
});

describe("pinnedPnpm", () => {
  it("reads the pnpm version from packageManager, without a hash", () => {
    assert.equal(pinnedPnpm('{"packageManager":"pnpm@10.7.0"}'), "10.7.0");
    assert.equal(
      pinnedPnpm('{"packageManager":"pnpm@10.7.0+sha512.abc"}'),
      "10.7.0",
    );
    assert.equal(pinnedPnpm('{"packageManager":"npm@10.0.0"}'), undefined);
    assert.equal(pinnedPnpm("{}"), undefined);
  });
});

describe("repoSlug", () => {
  it("reads owner/repo from HTTPS and SSH remotes", () => {
    assert.equal(repoSlug("https://github.com/owner/repo.git\n"), "owner/repo");
    assert.equal(repoSlug("git@github.com:owner/repo.git"), "owner/repo");
    assert.equal(repoSlug("https://github.com/owner/repo"), "owner/repo");
  });

  it("returns nothing for a non-GitHub remote", () => {
    assert.equal(repoSlug("https://example.com/owner/repo.git"), undefined);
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
