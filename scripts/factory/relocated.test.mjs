import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const OUTER = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => k !== "NODE_TEST_CONTEXT"),
);
const REPO = fileURLToPath(new URL("../..", import.meta.url));

describe("the commands do not depend on where the factory files sit", () => {
  it("behave the same from a folder that stands in for an installed package", () => {
    const dir = mkdtempSync(join(tmpdir(), "installed-"));
    const installed = join(dir, "node_modules", "software-factory");
    cpSync(join(REPO, "factory"), installed, { recursive: true });
    symlinkSync(
      join(REPO, "node_modules", ".pnpm"),
      join(dir, "node_modules", ".pnpm"),
    );
    for (const name of ["tsx", "zod", "@ai-hero"]) {
      symlinkSync(
        join(REPO, "node_modules", name),
        join(dir, "node_modules", name),
      );
    }
    const result = spawnSync(
      "node",
      ["--test", "scripts/factory/factory.test.mjs"],
      {
        cwd: REPO,
        encoding: "utf8",
        env: {
          ...OUTER,
          FACTORY_BIN_UNDER_TEST: join(
            installed,
            "scripts/factory/factory.mjs",
          ),
        },
      },
    );
    assert.equal(result.status, 0, result.stdout.slice(-3000));
    assert.match(result.stdout, /# pass [1-9]/);
  });
});
