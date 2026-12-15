import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "../../../../scripts/checks/worldTestTimeout.mjs";

const root = new URL("../../../../", import.meta.url);

const run = (args: string[]) => {
  const r = spawnSync("pnpm", args, {
    cwd: root,
    encoding: "utf8",
    timeout: WORLD_TEST_TIMEOUT_MS,
  });
  return { code: r.status, output: `${r.stdout}${r.stderr}` };
};

test("1420-S1 typecheck, lint and check:repo all exit 0", () => {
  for (const args of [
    ["--filter", "./packages/server", "typecheck"],
    ["lint"],
    ["check:repo"],
  ]) {
    const r = run(args);
    assert.equal(r.code, 0, `pnpm ${args.join(" ")}:\n${r.output}`);
  }
});
