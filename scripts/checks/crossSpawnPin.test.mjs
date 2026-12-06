import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("995 cross-spawn stays CommonJS", () => {
  it("995-S1 every cross-spawn in pnpm-lock.yaml is 7.1.0 or later and below 8", () => {
    const lock = readFileSync("pnpm-lock.yaml", "utf8");
    const versions = new Set(
      [...lock.matchAll(/^ {2}cross-spawn@(\d+)\.(\d+)\.(\d+):/gm)].map((m) =>
        m.slice(1, 4).map(Number),
      ),
    );
    const found = [...lock.matchAll(/^ {2}cross-spawn@(\d+\.\d+\.\d+):/gm)].map(
      (m) => m[1],
    );
    assert.ok(found.length > 0, "cross-spawn is resolved");
    for (const v of found) {
      const [major, minor] = v.split(".").map(Number);
      assert.equal(major, 7, `cross-spawn ${v} is 7.x`);
      assert.ok(minor >= 1, `cross-spawn ${v} is 7.1.0 or later`);
    }
    assert.ok(versions.size > 0);
  });

  it("995-S2 the cross-spawn override in pnpm-workspace.yaml allows no 8.x", () => {
    const ws = readFileSync("pnpm-workspace.yaml", "utf8");
    const line = ws.split("\n").find((l) => l.includes("cross-spawn@"));
    assert.ok(line, "override exists");
    const value = line
      .slice(line.lastIndexOf(":") + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    assert.match(
      value,
      /<\s*8(\.0\.0)?\b|\^7/,
      `override "${value}" has an upper bound below 8`,
    );
  });
});
