import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const scan = fileURLToPath(new URL("./secret-scan.mjs", import.meta.url));
const hasGitleaks = !spawnSync("gitleaks", ["--version"], { stdio: "ignore" })
  .error;
const dirs = [];
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
);

function repoWith(files) {
  const dir = mkdtempSync(join(tmpdir(), "secret-scan-"));
  dirs.push(dir);
  const git = (...a) =>
    spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], {
      cwd: dir,
      env,
    });
  git("init", "-q");
  for (const [name, text] of Object.entries(files)) {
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
      "README.md": "Set `TOKEN_KEYS=1:<base64>` in Vercel.\n",
      "code.ts": "const keys = process.env.TOKEN_KEYS;\n",
    });
    assert.equal(run(dir), 0);
  });
});
