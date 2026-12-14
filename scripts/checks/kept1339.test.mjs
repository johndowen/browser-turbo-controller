import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const run = (cwd, files) => {
  const r = spawnSync("pnpm", ["exec", "vitest", "run", ...files], {
    cwd,
    encoding: "utf8",
    timeout: WORLD_TEST_TIMEOUT_MS,
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
};

const testsImporting = (dir, pattern) =>
  readdirSync(`${dir}/src`)
    .filter((f) => /\.test\.tsx?$/.test(f) && !f.includes("1339"))
    .filter((f) => pattern.test(readFileSync(`${dir}/src/${f}`, "utf8")))
    .map((f) => `src/${f}`);

describe("1339 kept", () => {
  it("1339-S4 the existing tests of files this ticket changes pass unedited", () => {
    run(
      "packages/core",
      testsImporting("packages/core", /from "\.\/(ride|index)(\.js)?"/),
    );
    run("packages/web", [
      ...new Set([
        ...testsImporting("packages/web", /RideScreen/),
        "src/finishConfirm1101.test.tsx",
        "src/finishOverChart1198.test.tsx",
      ]),
    ]);
  });
});
