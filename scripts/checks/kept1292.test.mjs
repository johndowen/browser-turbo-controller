import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const run = (file) =>
  spawnSync("npx", ["tsx", "--test", file], {
    encoding: "utf8",
    timeout: WORLD_TEST_TIMEOUT_MS,
  });

describe("1292-S7 the handshake store keeps a message for its time to live", () => {
  it("1292-S7 the kept server tests pass (S7, S8, S12)", () => {
    const r = run("packages/server/cloud/cloudflare/kept1292.test.ts");
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});

describe("1292-S9 the server tests that import changed files pass", () => {
  it("1292-S9 the handshake and records tests pass", () => {
    const r = run("packages/server/cloud/cloudflare/workerJobs1139.test.ts");
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});
