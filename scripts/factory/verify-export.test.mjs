import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { exportCheckout, steps } from "./verify-export.mjs";

function repo() {
  const root = mkdtempSync(join(tmpdir(), "vx-src-"));
  const g = (...a) => spawnSync("git", a, { cwd: root, encoding: "utf8", env });
  g("init", "-q");
  g("config", "user.email", "a@b.c");
  g("config", "user.name", "t");
  writeFileSync(join(root, "f.txt"), "one");
  g("add", ".");
  g("commit", "-qm", "one");
  return { root, g };
}

const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
);

describe("verify export", () => {
  it("exports a working git repository at the commit and leaves the source untouched", () => {
    const { root, g } = repo();
    const sha = g("rev-parse", "HEAD").stdout.trim();
    writeFileSync(join(root, "f.txt"), "dirty");
    const dir = mkdtempSync(join(tmpdir(), "vx-dst-"));
    try {
      const r = exportCheckout(root, "HEAD", dir);
      assert.equal(r.ok, true);
      assert.ok(existsSync(join(dir, ".git")));
      const head = spawnSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
        env,
      });
      assert.equal(head.stdout.trim(), sha);
      assert.equal(
        spawnSync("git", ["log", "--oneline"], { cwd: dir, env }).status,
        0,
      );
      assert.equal(g("status", "--porcelain").stdout.trim(), "M f.txt");
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails when the commit does not exist", () => {
    const { root } = repo();
    const dir = mkdtempSync(join(tmpdir(), "vx-dst-"));
    assert.equal(exportCheckout(root, "nope", dir).ok, false);
    rmSync(root, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  });

  it("steps retry a failed install once and name failing tests", () => {
    assert.match(steps, /for try in 1 2/);
    assert.match(steps, /dependency install FAILED/);
    assert.match(steps, /Failing tests and errors:/);
  });
});
