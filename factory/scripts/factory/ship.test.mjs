import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

const CLEAN_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
);

const FACTORY = new URL("./factory.mjs", import.meta.url).pathname;

const PROJECT_SETTINGS = readFileSync(
  new URL("../../../factory.settings.json", import.meta.url),
  "utf8",
);

function git(cwd, ...args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: CLEAN_ENV,
  }).trim();
}

function setup({ pendingPolls, finalBucket }) {
  const root = mkdtempSync(join(tmpdir(), "ship-"));
  const origin = join(root, "origin.git");
  const work = join(root, "work");
  const bin = join(root, "bin");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, work);
  git(work, "config", "user.email", "t@example.com");
  git(work, "config", "user.name", "t");
  writeFileSync(join(work, "a.txt"), "a");
  writeFileSync(join(work, "factory.settings.json"), PROJECT_SETTINGS);
  git(work, "add", ".");
  git(work, "commit", "-qm", "base");
  git(work, "push", "-q", "origin", "main");
  git(work, "checkout", "-qb", "feature/x");
  writeFileSync(join(work, "b.txt"), "b");
  git(work, "add", ".");
  git(work, "commit", "-qm", "RALPH: change");
  execFileSync("mkdir", ["-p", bin]);
  const counter = join(root, "polls");
  const log = join(root, "gh.log");
  const notes = join(root, "notes.log");
  writeFileSync(counter, "0");
  writeFileSync(
    join(bin, "gh"),
    `#!/usr/bin/env bash
echo "$*" >> "${log}"
case "$1 $2" in
  "pr list") echo https://example.test/pr/1 ;;
  "pr checks")
    n=$(cat "${counter}"); echo $((n+1)) > "${counter}"
    if [ "$n" -lt ${pendingPolls} ]; then echo '[{"name":"ci","bucket":"pending"}]'; else echo '[{"name":"ci","bucket":"${finalBucket}"}]'; fi ;;
  "pr view") echo "Door: two-way. A revert undoes it." ;;
  "pr merge") echo merged ;;
  "run list") echo "" ;;
esac
`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  writeFileSync(
    join(bin, "notify"),
    `#!/usr/bin/env bash\necho "$1" >> "${notes}"\n`,
  );
  chmodSync(join(bin, "notify"), 0o755);
  return { root, work, bin, counter, log, notes };
}

function run(ctx, extra = {}) {
  return spawnSync("node", [FACTORY, "ship"], {
    cwd: ctx.work,
    encoding: "utf8",
    env: {
      ...CLEAN_ENV,
      PATH: `${ctx.bin}:${process.env.PATH}`,
      FACTORY_CLONE: ctx.work,
      SHIP_POLL_SECONDS: "0",
      SHIP_SETTLE_SECONDS: "0",
      SHIP_NOTIFY_CMD: join(ctx.bin, "notify"),
      ...extra,
    },
  });
}

describe("ship waits for CI and tells the owner", () => {
  it("a CI run far longer than 8 minutes does not end ship early and the merge is notified", () => {
    const ctx = setup({ pendingPolls: 40, finalBucket: "pass" });
    const r = run(ctx);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(readFileSync(ctx.counter, "utf8").trim(), "41");
    assert.match(readFileSync(ctx.log, "utf8"), /pr merge .* --merge/);
    assert.match(readFileSync(ctx.notes, "utf8"), /^merged:/m);
  });
  it("red CI after a long wait is notified and nothing is merged", () => {
    const ctx = setup({ pendingPolls: 40, finalBucket: "fail" });
    const r = run(ctx);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(readFileSync(ctx.log, "utf8"), /pr merge/);
    assert.match(readFileSync(ctx.notes, "utf8"), /^red:/m);
  });
  it("a held pull request is notified", () => {
    const ctx = setup({ pendingPolls: 0, finalBucket: "pass" });
    writeFileSync(join(ctx.work, ".env.local"), "x");
    git(ctx.work, "add", "-f", ".");
    git(ctx.work, "commit", "-qm", "secret");
    const r = run(ctx);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(readFileSync(ctx.notes, "utf8"), /^held:/m);
  });
  it("a CI run that never finishes ends ship at the limit naming the pull request with a non-zero exit and no merge", () => {
    const ctx = setup({ pendingPolls: 100000, finalBucket: "pass" });
    const r = run(ctx, {
      SHIP_CI_LIMIT_SECONDS: "900",
      SHIP_TICK_SECONDS: "30",
    });
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(readFileSync(ctx.log, "utf8"), /pr merge/);
    assert.match(
      readFileSync(ctx.notes, "utf8"),
      /^timed out: CI is still running .*https:\/\/example\.test\/pr\/1/m,
    );
    assert.equal(readFileSync(ctx.notes, "utf8").trim().split("\n").length, 1);
  });
  it("a CI run longer than 8 minutes but inside the limit merges", () => {
    const ctx = setup({ pendingPolls: 20, finalBucket: "pass" });
    const r = run(ctx, {
      SHIP_CI_LIMIT_SECONDS: "900",
      SHIP_TICK_SECONDS: "30",
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(readFileSync(ctx.notes, "utf8"), /^merged:/m);
  });
  it("red CI stops ship at once naming the failing check", () => {
    const ctx = setup({ pendingPolls: 0, finalBucket: "fail" });
    run(ctx);
    assert.equal(readFileSync(ctx.counter, "utf8").trim(), "1");
    assert.match(readFileSync(ctx.notes, "utf8"), /^red: .*ci/m);
  });
});

describe("ship finds the factory by package root", () => {
  it("its shared helper lives inside the factory package, not the project scripts", () => {
    assert.ok(existsSync(new URL("./lib.mjs", import.meta.url)));
    assert.ok(
      !existsSync(new URL("../../../scripts/factory/lib.mjs", import.meta.url)),
    );
  });
});
