import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { storageDocProblems } from "./storageRules.mjs";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

describe("1301 kept", () => {
  it("1301-S7 the storage tests pass unedited", () => {
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        ...[
          "deviceStore",
          "storageFailure",
          "answersFresh1184",
          "calendarUploaded1191",
        ].map(
          (f) =>
            `src/${f}.test.${f.includes("1184") || f.includes("1191") ? "tsx" : "ts"}`,
        ),
      ],
      { cwd: "packages/web", encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    const s = spawnSync(
      "pnpm",
      ["exec", "tsx", "--test", "scripts/checks/storageRules.test.mjs"],
      { encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(s.status, 0, `${s.stdout}\n${s.stderr}`);
  });

  it("1301-S8 the storage inventory check reports no problems", () => {
    const sources = [];
    for (const pkg of readdirSync("packages")) {
      const dir = `packages/${pkg}/src`;
      let files = [];
      try {
        files = readdirSync(dir);
      } catch {
        continue;
      }
      for (const f of files)
        if (/\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
          sources.push([`${dir}/${f}`, readFileSync(`${dir}/${f}`, "utf8")]);
    }
    assert.deepEqual(
      storageDocProblems(readFileSync("docs/storage.md", "utf8"), sources),
      [],
    );
  });
});
