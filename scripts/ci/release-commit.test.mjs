import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { releaseCommit } from "./release-commit.mjs";

const env = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );

const run = (cwd, ...args) =>
  execFileSync("git", args, { cwd, encoding: "utf8", env: env() }).trim();

const VARS = {
  RELEASE_AUTHOR_NAME: "The Owner",
  RELEASE_AUTHOR_EMAIL: "owner@example.com",
};

function setup(authorName, authorEmail) {
  const root = mkdtempSync(join(tmpdir(), "release-"));
  const origin = join(root, "origin.git");
  const work = join(root, "work");
  execFileSync("git", ["init", "--bare", "-b", "main", origin], {
    env: env(),
  });
  execFileSync("git", ["clone", origin, work], { stdio: "ignore", env: env() });
  run(work, "config", "user.name", authorName);
  run(work, "config", "user.email", authorEmail);
  writeFileSync(join(work, "a.txt"), "a");
  run(work, "add", ".");
  run(work, "commit", "-m", "change");
  run(work, "push", "origin", "HEAD:main");
  return { origin, work, sha: run(work, "rev-parse", "HEAD") };
}

describe("release commit", () => {
  it("a contributor's commit is released under the owner's name", () => {
    const { origin, work, sha } = setup("Contributor", "c@example.com");
    const result = releaseCommit({ cwd: work, sha, env: VARS });
    assert.equal(result.released, true);
    const tip = run(origin, "rev-parse", "release");
    assert.equal(tip, result.commit);
    assert.equal(
      run(origin, "log", "-1", "--format=%an <%ae>", tip),
      "The Owner <owner@example.com>",
    );
    assert.match(
      run(origin, "log", "-1", "--format=%cn", tip),
      /github-actions/,
    );
    run(origin, "merge-base", "--is-ancestor", sha, tip);
    assert.equal(
      run(origin, "rev-parse", `${tip}^{tree}`),
      run(origin, "rev-parse", `${sha}^{tree}`),
    );
    assert.equal(run(origin, "rev-parse", "main"), sha);
  });

  it("the owner's own commit is released and a later commit keeps every earlier one", () => {
    const { origin, work, sha } = setup("The Owner", "owner@example.com");
    releaseCommit({ cwd: work, sha, env: VARS });
    writeFileSync(join(work, "b.txt"), "b");
    run(work, "add", ".");
    run(work, "commit", "-m", "second");
    run(work, "push", "origin", "HEAD:main");
    const second = run(work, "rev-parse", "HEAD");
    const result = releaseCommit({ cwd: work, sha: second, env: VARS });
    assert.equal(result.released, true);
    run(origin, "merge-base", "--is-ancestor", sha, "release");
    run(origin, "merge-base", "--is-ancestor", second, "release");
  });

  it("a missing variable stops and names it", () => {
    const { origin, work, sha } = setup("Contributor", "c@example.com");
    assert.throws(
      () =>
        releaseCommit({ cwd: work, sha, env: { RELEASE_AUTHOR_NAME: "x" } }),
      /RELEASE_AUTHOR_EMAIL/,
    );
    assert.throws(() => run(origin, "rev-parse", "release"));
  });

  it("an already-released commit adds no second release commit", () => {
    const { origin, work, sha } = setup("Contributor", "c@example.com");
    const first = releaseCommit({ cwd: work, sha, env: VARS });
    const again = releaseCommit({ cwd: work, sha, env: VARS });
    assert.equal(again.released, false);
    assert.equal(run(origin, "rev-parse", "release"), first.commit);
  });
});
