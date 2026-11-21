import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

describe("new-worktree.sh", () => {
  it("fails with one clear instruction when pnpm is missing", () => {
    const empty = mkdtempSync(join(tmpdir(), "no-pnpm-"));
    const result = spawnSync(
      "/bin/bash",
      [join(import.meta.dirname, "new-worktree.sh"), "feature/x"],
      { env: { PATH: empty }, encoding: "utf8" },
    );
    assert.equal(result.status, 1);
    const lines = result.stderr.trim().split("\n");
    assert.equal(lines.length, 1);
    assert.match(lines[0], /corepack enable pnpm/);
  });
});
