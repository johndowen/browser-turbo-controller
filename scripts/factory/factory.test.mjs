import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

const FACTORY =
  process.env.FACTORY_BIN_UNDER_TEST ??
  new URL(
    "../../node_modules/@johndowen/software-factory/factory/scripts/factory/factory.mjs",
    import.meta.url,
  ).pathname;
const CLEAN_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
);

const PROJECT_SETTINGS = readFileSync(
  new URL("../../factory.settings.json", import.meta.url),
  "utf8",
);

function git(cwd, ...args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: CLEAN_ENV,
  }).trim();
}

function repo() {
  const root = mkdtempSync(join(tmpdir(), "factory-"));
  const origin = join(root, "origin.git");
  const work = join(root, "work");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, work);
  git(work, "config", "user.email", "t@example.com");
  git(work, "config", "user.name", "t");
  writeFileSync(join(work, "a.txt"), "a\n");
  writeFileSync(join(work, "factory.settings.json"), PROJECT_SETTINGS);
  git(work, "add", ".");
  git(work, "commit", "-qm", "base");
  git(work, "push", "-q", "origin", "main");
  return { root, origin, work };
}

function fakeBin(root, scripts) {
  const bin = join(root, "bin");
  mkdirSync(bin, { recursive: true });
  for (const [name, body] of Object.entries(scripts)) {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  return bin;
}

function bareTools(root) {
  const bin = join(root, "bare-bin");
  mkdirSync(bin, { recursive: true });
  for (const tool of [
    process.execPath,
    "git",
    "ps",
    "tar",
    "bash",
    "env",
    "dirname",
  ]) {
    const found = tool.startsWith("/")
      ? tool
      : execFileSync("which", [tool], { encoding: "utf8" }).trim();
    symlinkSync(found, join(bin, found.split("/").at(-1)));
  }
  return bin;
}

function factory(work, args, env = {}) {
  return spawnSync("node", [FACTORY, ...args], {
    cwd: work,
    encoding: "utf8",
    env: {
      ...CLEAN_ENV,
      FACTORY_CLONE: work,
      FACTORY_SKIP_INSTALL: "1",
      FACTORY_SKIP_LABEL: "1",
      ...env,
    },
  });
}

describe("factory branch", () => {
  it("creates feature/<name> and its worktree off main", () => {
    const { work } = repo();
    const r = factory(work, ["branch", "rides"]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const dir = `${work}-wt`;
    assert.equal(git(dir, "branch", "--show-current"), "feature/rides");
    assert.equal(git(dir, "rev-parse", "HEAD"), git(work, "rev-parse", "main"));
  });
  it("refuses main, a security lane and a name that already exists", () => {
    const { work } = repo();
    for (const name of ["main", "security/x"]) {
      const r = factory(work, ["branch", name]);
      assert.notEqual(r.status, 0, name);
      assert.match(r.stderr, /refusing/);
    }
    git(work, "branch", "feature/taken");
    const taken = factory(work, ["branch", "taken"]);
    assert.notEqual(taken.status, 0);
    assert.match(taken.stderr, /already exists/);
    assert.equal(existsSync(`${work}-wt`), false);
  });
});

describe("factory stop", () => {
  it("ends the loop and removes its sandboxes and leaves branches untouched", async () => {
    const { root, work } = repo();
    git(work, "branch", "sandcastle/issue-9");
    git(work, "checkout", "-qb", "feature/x");
    const calls = join(root, "docker.log");
    const bin = fakeBin(root, {
      docker: `echo "$*" >> "${calls}"
case "$1" in
  ps) echo abc123 ;;
  inspect) echo "${work}/.sandcastle/worktrees/1 /elsewhere" ;;
esac`,
    });
    const loop = spawn(
      "node",
      [
        "-e",
        "setInterval(() => {}, 1000)",
        "tsx",
        "factory/.sandcastle/supervise.ts",
      ],
      { cwd: work, detached: true, stdio: "ignore" },
    );
    const exited = new Promise((r) => loop.on("exit", r));
    await new Promise((r) => setTimeout(r, 300));
    const before = git(work, "branch", "--format=%(refname:short)");
    const r = factory(work, ["stop", "--json"], {
      PATH: `${bin}:${process.env.PATH}`,
      FACTORY_SANDBOX: "docker",
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(
      [
        JSON.parse(r.stdout).data.stopped,
        JSON.parse(r.stdout).data.containersRemoved,
      ],
      [1, 1],
    );
    await exited;
    assert.match(readFileSync(calls, "utf8"), /rm -f abc123/);
    assert.equal(git(work, "branch", "--format=%(refname:short)"), before);
  });
});

describe("factory sync", () => {
  function behind() {
    const ctx = repo();
    git(ctx.work, "checkout", "-qb", "feature/x");
    writeFileSync(join(ctx.work, "b.txt"), "b\n");
    git(ctx.work, "add", ".");
    git(ctx.work, "commit", "-qm", "feature");
    const other = join(ctx.root, "other");
    git(ctx.root, "clone", "-q", ctx.origin, other);
    git(other, "config", "user.email", "t@example.com");
    git(other, "config", "user.name", "t");
    return { ...ctx, other };
  }
  function pushMain(other, file, text) {
    writeFileSync(join(other, file), text);
    git(other, "add", ".");
    git(other, "commit", "-qm", `main ${file}`);
    git(other, "push", "-q", "origin", "main");
  }
  it("merges origin/main when behind", () => {
    const { work, other } = behind();
    pushMain(other, "c.txt", "c\n");
    const r = factory(work, ["sync"]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(existsSync(join(work, "c.txt")));
  });
  it("does nothing when not behind", () => {
    const { work } = behind();
    const head = git(work, "rev-parse", "HEAD");
    const r = factory(work, ["sync"]);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /up to date/);
    assert.equal(git(work, "rev-parse", "HEAD"), head);
  });
  it("stops naming the conflicting files when the merge conflicts", () => {
    const { work, other } = behind();
    writeFileSync(join(work, "a.txt"), "feature side\n");
    git(work, "commit", "-qam", "edit a");
    pushMain(other, "a.txt", "main side\n");
    const head = git(work, "rev-parse", "HEAD");
    const r = factory(work, ["sync"]);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /conflicts in: a\.txt/);
    assert.equal(git(work, "rev-parse", "HEAD"), head);
    assert.equal(git(work, "status", "--porcelain"), "");
  });
});

describe("factory status", () => {
  const log = [
    "Planning complete.",
    "verdict #11 screens-seen PASS: ok",
    "verdict #12 screens-seen FAIL: a screen was not rendered",
    "  ✗ issue-13 (sandcastle/issue-13) failed: agent crashed",
    "Browser suite: failed",
    "preflight: the browser suite is red",
    "",
  ].join("\n");
  it("prints why the run ended, each ticket's outcome, the failed gate and the browser suite", () => {
    const { root, work } = repo();
    git(work, "checkout", "-qb", "feature/x");
    const home = join(root, "home");
    mkdirSync(home);
    writeFileSync(
      join(home, "sandcastle-run-feature-x-20261122-101010.log"),
      log,
    );
    const r = factory(work, ["status"], { HOME: home, PATH: bareTools(root) });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /STOPPED: preflight: the browser suite is red/);
    assert.match(r.stdout, /#11: passed every gate/);
    assert.match(
      r.stdout,
      /#12: failed gate screens-seen: a screen was not rendered/,
    );
    assert.match(r.stdout, /#13: failed: agent crashed/);
    assert.match(r.stdout, /final browser suite: failed/);
  });
  it("lists the tickets the next launch would pick up, as the old script did", () => {
    const { root, work } = repo();
    const calls = join(root, "pnpm.log");
    const bin = fakeBin(root, {
      pnpm: `echo "$*" >> "${calls}"; echo "next launch would pick up: none"`,
    });
    const r = factory(work, ["status"], {
      HOME: join(root, "empty"),
      PATH: `${bin}:${process.env.PATH}`,
    });
    assert.match(r.stdout, /next launch would pick up/);
    assert.match(readFileSync(calls, "utf8"), /ready-issues\.ts --status/);
  });
});

describe("factory doctor", () => {
  it("names each missing prerequisite with the one thing to do, before any run", () => {
    const { root, work } = repo();
    const home = join(root, "home");
    mkdirSync(home);
    const r = factory(work, ["doctor"], {
      HOME: home,
      PATH: bareTools(root),
      FACTORY_SANDBOX: "docker",
    });
    assert.notEqual(r.status, 0);
    for (const name of [
      "docker",
      "sandbox image",
      "agent auth",
      "gitleaks",
      "browser libraries",
    ]) {
      assert.match(r.stdout, new RegExp(`${name}: MISSING\\. \\S`));
    }
    assert.match(r.stdout, /sandcastle docker build-image/);
  });
});

describe("every verb speaks JSON and fails with an exit code", () => {
  it("prints one JSON object and exits non-zero on failure", () => {
    const { work } = repo();
    const bad = factory(work, ["branch", "main", "--json"]);
    assert.notEqual(bad.status, 0);
    const parsed = JSON.parse(bad.stdout);
    assert.equal(parsed.ok, false);
    assert.match(parsed.error, /refusing/);
    const good = factory(work, ["sync", "--json"]);
    assert.equal(good.status, 1);
    const unknown = factory(work, ["nope", "--json"]);
    assert.equal(unknown.status, 1);
    assert.equal(JSON.parse(unknown.stdout).ok, false);
  });
  it("succeeds with JSON for a verb that works", () => {
    const { work } = repo();
    git(work, "checkout", "-qb", "feature/x");
    const r = factory(work, ["sync", "--json"]);
    assert.equal(r.status, 0);
    assert.equal(JSON.parse(r.stdout).ok, true);
  });
});

describe("the other verbs do what the scripts did", () => {
  it("group forwards to the grouping check and launch runs the supervisor", () => {
    const { root, work } = repo();
    const calls = join(root, "pnpm.log");
    const bin = fakeBin(root, {
      pnpm: `echo "$*" >> "${calls}"`,
      corepack: "exit 0",
    });
    const home = join(root, "home");
    mkdirSync(home);
    const env = { HOME: home, PATH: `${bin}:${process.env.PATH}` };
    factory(work, ["group", "feature/x", "1", "2"], env);
    factory(work, ["launch"], { ...env, FACTORY_LAUNCH_WAIT_MS: "200" });
    const text = readFileSync(calls, "utf8");
    assert.match(text, /group\.ts feature\/x 1 2/);
    assert.match(text, /install --frozen-lockfile/);
    assert.match(text, /run supervise/);
    assert.equal(
      readdirSync(home).some((f) => /^sandcastle-run-.*\.log$/.test(f)),
      true,
    );
  });
  it("ship refuses main and a branch behind origin/main", () => {
    const { work } = repo();
    assert.match(factory(work, ["ship"]).stderr, /not main$/m);
    git(work, "checkout", "-qb", "feature/x");
    git(work, "push", "-q", "origin", "HEAD:refs/heads/other");
    writeFileSync(join(work, "z.txt"), "z");
    git(work, "add", ".");
    git(work, "commit", "-qm", "z");
    git(work, "push", "-q", "origin", "HEAD:main");
    git(work, "reset", "-q", "--hard", "HEAD~1");
    assert.match(factory(work, ["ship"]).stderr, /behind origin\/main/);
  });
  it("ship never pushes main and decides the door from the diff", () => {
    const src = readFileSync(
      join(
        import.meta.dirname,
        "../../node_modules/@johndowen/software-factory/factory/scripts/factory/ship.mjs",
      ),
      "utf8",
    );
    assert.match(src, /HEAD:refs\/heads\/\$\{branch\}/);
    assert.match(src, /"--decide", "origin\/main"/);
    assert.match(src, /startsWith\("merge:"\)/);
    assert.doesNotMatch(src, /refs\/heads\/main/);
  });
});

describe("one command, nothing host specific", () => {
  it("runs in a non-login shell with only node on the PATH", () => {
    const { root, work } = repo();
    const r = factory(work, ["sync", "--json"], { PATH: bareTools(root) });
    assert.equal(JSON.parse(r.stdout).verb, "sync");
  });
  it("has no Windows wrapper and the old scripts are gone", () => {
    for (const old of [
      "wsl",
      "launch",
      "status",
      "verify",
      "ship",
      "group",
      "common",
      "install-supervision",
    ]) {
      assert.equal(
        existsSync(join(import.meta.dirname, `${old}.sh`)),
        false,
        old,
      );
    }
    assert.equal(
      existsSync(join(import.meta.dirname, "..", "new-worktree.sh")),
      false,
    );
  });
  it("nothing in the repo or docs tells anyone to run the old scripts", () => {
    const files = execFileSync(
      "git",
      ["ls-files", "-co", "--exclude-standard"],
      {
        encoding: "utf8",
      },
    )
      .split("\n")
      .filter(
        (f) =>
          f &&
          existsSync(f) &&
          !f.endsWith("factory.test.mjs") &&
          !f.endsWith(".png"),
      );
    const old =
      /factory\/(launch|status|verify|ship|group|wsl|common|install-supervision)\.sh|new-worktree\.sh/;
    const hits = files.filter((f) => old.test(readFileSync(f, "utf8")));
    assert.deepEqual(hits, []);
  });
  it("the README lists the verbs in one place", () => {
    const readme = readFileSync(join(import.meta.dirname, "README.md"), "utf8");
    for (const verb of [
      "launch",
      "status",
      "group",
      "verify",
      "ship",
      "branch",
      "stop",
      "sync",
      "doctor",
    ]) {
      assert.match(readme, new RegExp(`\\| \`${verb}[ \`]`));
    }
  });
});

describe("factory logs verb and status age", () => {
  it("prints the log and reports the age of the newest progress line", async () => {
    const { appendFactoryLog, newestProgressAgeSeconds, readFactoryLog } =
      await import(
        "../../node_modules/@johndowen/software-factory/factory/scripts/factory/factorylog.mjs"
      );
    const file = join(mkdtempSync(join(tmpdir(), "flog-")), "f.log");
    appendFactoryLog({ type: "start", step: "implementer", ticket: "1" }, file);
    appendFactoryLog(
      {
        type: "progress",
        kind: "commit",
        step: "implementer",
        ticket: "1",
        text: "abc",
        time: new Date(Date.now() - 90_000),
      },
      file,
    );
    const r = spawnSync("node", [FACTORY, "logs"], {
      encoding: "utf8",
      env: { ...CLEAN_ENV, FACTORY_LOG: file },
    });
    assert.match(r.stdout, / start implementer #1/);
    assert.match(r.stdout, / progress implementer #1 commit abc/);
    const age = newestProgressAgeSeconds(readFactoryLog(file));
    assert.ok(age >= 89 && age < 100);
  });

  it("follows the log", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "flog-")), "f.log");
    writeFileSync(file, "");
    const child = spawn("node", [FACTORY, "logs", "--follow"], {
      env: { ...CLEAN_ENV, FACTORY_LOG: file },
    });
    let seen = "";
    child.stdout.on("data", (d) => {
      seen += d;
    });
    await new Promise((r) => setTimeout(r, 500));
    const { appendFactoryLog } = await import(
      "../../node_modules/@johndowen/software-factory/factory/scripts/factory/factorylog.mjs"
    );
    appendFactoryLog({ type: "output", step: "x", text: "later" }, file);
    await new Promise((r) => setTimeout(r, 1000));
    child.kill();
    assert.match(seen, /later/);
  });
});

describe("factory package layout", () => {
  it("the shared helper sits beside the verbs inside the package", () => {
    assert.ok(
      existsSync(
        new URL(
          "../../node_modules/@johndowen/software-factory/factory/scripts/factory/lib.mjs",
          import.meta.url,
        ),
      ),
    );
    assert.ok(!existsSync(new URL("./lib.mjs", import.meta.url)));
  });
});

const ALL_VERBS = [
  "status",
  "launch",
  "group",
  "verify",
  "ship",
  "branch",
  "stop",
  "sync",
  "doctor",
  "logs",
  "next",
];

function oneLine(r) {
  assert.notEqual(r.status, 0, r.stdout);
  const lines = r.stderr.trim().split("\n");
  assert.equal(lines.length, 1, r.stderr);
  assert.doesNotMatch(r.stderr, /\n\s+at |node:internal|ENOENT/);
  return lines[0];
}

describe("every verb checks the project config at start-up", () => {
  it("stops with one line naming the missing file and first missing field", () => {
    const { root } = repo();
    const bare = join(root, "bare");
    mkdirSync(bare);
    git(bare, "init", "-q");
    for (const verb of ALL_VERBS) {
      const line = oneLine(factory(bare, [verb]));
      assert.match(line, /factory\.settings\.json is missing/, verb);
      assert.match(line, /securityOwner/, verb);
    }
  });

  it("names an invalid field in one line for every verb", () => {
    const { work } = repo();
    const settings = JSON.parse(PROJECT_SETTINGS);
    settings.project.humanLimit = 0;
    writeFileSync(
      join(work, "factory.settings.json"),
      JSON.stringify(settings),
    );
    for (const verb of ALL_VERBS) {
      assert.match(oneLine(factory(work, [verb])), /project\.humanLimit/, verb);
    }
  });

  it("refuses a factory version the config does not support, in the same check", () => {
    const { work } = repo();
    const settings = JSON.parse(PROJECT_SETTINGS);
    settings.engine = ">=99.0.0";
    writeFileSync(
      join(work, "factory.settings.json"),
      JSON.stringify(settings),
    );
    for (const verb of ALL_VERBS) {
      const line = oneLine(factory(work, [verb]));
      assert.match(line, /engine ">=99\.0\.0" does not support/, verb);
    }
  });
});

describe("sandboxes belong to one project", () => {
  function twoProjects() {
    const { root, work } = repo();
    const bin = fakeBin(root, {
      docker: `case "$1" in
  ps) printf 'mine1\\tmine-name\\tUp 1m\\nother1\\tother-name\\tUp 2m\\n' ;;
  inspect) case "$4" in
    mine1) echo "${work}/.sandcastle/worktrees/1" ;;
    *) echo "/somewhere/else/.sandcastle/worktrees/1" ;;
  esac ;;
  rm) echo "$*" >> "${root}/rm.log" ;;
esac`,
    });
    return { root, work, bin };
  }

  it("status lists only this project's containers", () => {
    const { work, bin } = twoProjects();
    const r = factory(work, ["status"], {
      PATH: `${bin}:${process.env.PATH}`,
      FACTORY_SANDBOX: "docker",
    });
    assert.match(r.stdout, /mine-name/);
    assert.doesNotMatch(r.stdout, /other-name/);
  });

  it("stop removes only this project's containers", () => {
    const { root, work, bin } = twoProjects();
    const r = factory(work, ["stop"], {
      PATH: `${bin}:${process.env.PATH}`,
      FACTORY_SANDBOX: "docker",
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const log = readFileSync(join(root, "rm.log"), "utf8");
    assert.match(log, /mine1/);
    assert.doesNotMatch(log, /other1/);
  });
});
