import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { trackedFiles } from "./trackedFiles.ts";

describe("tracked file listing without .git", () => {
  it("lists the files of an export that has no .git, skipping node_modules", () => {
    const root = mkdtempSync(join(tmpdir(), "export-"));
    mkdirSync(join(root, "src"));
    mkdirSync(join(root, "node_modules"));
    writeFileSync(join(root, "src", "a.ts"), "x");
    writeFileSync(join(root, "node_modules", "b.js"), "x");
    assert.deepEqual(trackedFiles(root), ["src/a.ts"]);
  });
});
