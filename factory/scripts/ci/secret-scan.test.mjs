import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { assertNeutralFile } from "../checks/neutralTest.mjs";
import { FIXTURE_PROJECT } from "../factory/tree-test.mjs";

const scan = fileURLToPath(new URL("./secret-scan.mjs", import.meta.url));
const hasGitleaks = !spawnSync("gitleaks", ["--version"], { stdio: "ignore" })
  .error;
const dirs = [];
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
);

const PROJECT_RULES = `[extend]
useDefault = true

[[rules]]
id = "token-keys"
description = "Connection-token encryption key committed"
regex = '''TOKEN_KEYS["']?\\s*[:=]\\s*["']?(?:\\d+:[A-Za-z0-9+/]{43}=)'''
keywords = ["token_keys"]
`;

function repoWith(files) {
  const dir = mkdtempSync(join(tmpdir(), "secret-scan-"));
  dirs.push(dir);
  const git = (...a) =>
    spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], {
      cwd: dir,
      env,
    });
  git("init", "-q");
  for (const [name, text] of Object.entries({
    ".gitleaks.toml": PROJECT_RULES,
    ...files,
  })) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  git("add", ".");
  git("commit", "-qm", "test");
  return dir;
}

const run = (cwd) =>
  spawnSync("node", [scan], { cwd, env, encoding: "utf8" }).status;

describe("secret scan, TOKEN_KEYS rule", {
  skip: !hasGitleaks && "gitleaks not installed",
}, () => {
  after(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  });

  it("reports a committed TOKEN_KEYS value", () => {
    const key = randomBytes(32).toString("base64");
    assert.equal(run(repoWith({ ".env.example": `TOKEN_KEYS=1:${key}\n` })), 1);
  });

  it("ignores a documentation placeholder and a read of the variable", () => {
    const dir = repoWith({
      "README.md": "Set `TOKEN_KEYS=1:<base64>` in the host.\n",
      "code.ts": "const keys = process.env.TOKEN_KEYS;\n",
    });
    assert.equal(run(dir), 0);
  });
});

describe("secret scan --staged hands the staged diff to gitleaks", () => {
  it("passes the staged flag and skips the shallow-clone check", () => {
    const dir = mkdtempSync(join(tmpdir(), "secret-fake-"));
    dirs.push(dir);
    const log = join(dir, "args.txt");
    const fake = join(dir, "gitleaks");
    writeFileSync(fake, `#!/bin/sh\necho "$@" >> "${log}"\nexit 0\n`, {
      mode: 0o755,
    });
    const r = spawnSync("node", [scan, "--staged"], {
      cwd: dir,
      env: { ...env, PATH: `${dir}:${env.PATH}` },
      encoding: "utf8",
    });
    assert.equal(r.status, 0);
    assert.match(readFileSync(log, "utf8"), /git --staged/);
  });

  it("uses the project's own rules file, and none when the project has none", () => {
    const dir = mkdtempSync(join(tmpdir(), "secret-fake-"));
    dirs.push(dir);
    const log = join(dir, "args.txt");
    writeFileSync(
      join(dir, "gitleaks"),
      `#!/bin/sh\necho "$@" >> "${log}"\nexit 0\n`,
      { mode: 0o755 },
    );
    const scanWith = () =>
      spawnSync("node", [scan, "--staged"], {
        cwd: dir,
        env: { ...env, PATH: `${dir}:${env.PATH}` },
        encoding: "utf8",
      });
    scanWith();
    assert.doesNotMatch(readFileSync(log, "utf8"), /--config/);
    writeFileSync(join(dir, ".gitleaks.toml"), PROJECT_RULES);
    scanWith();
    assert.match(
      readFileSync(log, "utf8"),
      new RegExp(`--config ${join(dir, ".gitleaks.toml")}`),
    );
  });
});

describe("sandbox image base layer", () => {
  it("installs gitleaks", () => {
    const docker = readFileSync(
      new URL("../../.sandcastle/image/base.Dockerfile", import.meta.url),
      "utf8",
    );
    assert.match(docker, /gitleaks/);
  });
});

describe("secret scan on staged changes (commit check)", {
  skip: !hasGitleaks && "gitleaks not installed",
}, () => {
  const stagedRun = (cwd) =>
    spawnSync("node", [scan, "--staged"], { cwd, env, encoding: "utf8" });
  function stage(files) {
    const dir = mkdtempSync(join(tmpdir(), "secret-staged-"));
    dirs.push(dir);
    spawnSync("git", ["init", "-q"], { cwd: dir, env });
    for (const [name, text] of Object.entries({
      ".gitleaks.toml": PROJECT_RULES,
      ...files,
    })) {
      writeFileSync(join(dir, name), text);
    }
    spawnSync("git", ["add", "."], { cwd: dir, env });
    return dir;
  }

  it("refuses a staged token-like value, naming the file and line", () => {
    const key = randomBytes(32).toString("base64");
    const r = stagedRun(
      stage({ "leak.test.ts": `\nconst a = 1;\nTOKEN_KEYS=1:${key}\n` }),
    );
    assert.equal(r.status, 1);
    assert.match(r.stdout + r.stderr, /File:\s+leak\.test\.ts/);
    assert.match(r.stdout + r.stderr, /Line:\s+3/);
  });

  it("passes a placeholder and a value built when the test runs", () => {
    const dir = stage({
      "a.test.ts":
        "const k = 'TOKEN_KEYS=1:<base64>';\nconst f = 'TOKEN_KEYS=1:' + 'x'.repeat(5);\n",
    });
    assert.equal(stagedRun(dir).status, 0);
  });

  it("is the pre-commit hook", () => {
    const hook = readFileSync(
      new URL("../../../lefthook.yml", import.meta.url),
      "utf8",
    );
    assert.match(hook, /pre-commit:[\s\S]*secret-scan\.mjs --staged/);
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});

it("stands alone: the tree tests run against a shipped fixture project", () => {
  assert.equal(FIXTURE_PROJECT, "factory/fixture-project");
});
