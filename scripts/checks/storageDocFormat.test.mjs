import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";

describe("1374 storage doc format", () => {
  it("1374-S1 docs/storage.md is formatted the way the formatter prints it", () => {
    const r = spawnSync(
      "pnpm",
      ["exec", "biome", "check", "docs/storage.md", "--error-on-warnings"],
      { encoding: "utf8" },
    );
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  });
});
