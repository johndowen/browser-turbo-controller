import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const baseRef = "2fd3abc";

describe("this project's secret scan configuration", () => {
  it("adds no rule or allowlist entry (config and ignore file are unchanged)", () => {
    const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
    const atBase = (f) =>
      spawnSync("git", ["show", `${baseRef}:${f}`], { encoding: "buffer" })
        .stdout;
    for (const f of [".gitleaks.toml", ".gitleaksignore"]) {
      assert.equal(sha256(readFileSync(f)), sha256(atBase(f)));
    }
  });
});
