import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHECKS } from "../scripts/ci/checks.mjs";
import { type CiCheck, runCiChecks } from "./ciChecks.ts";

const ok = () => ({ ok: true, tail: "" });

describe("runCiChecks", () => {
  it("runs every check in the shared CI list, so a new entry needs no other edit", async () => {
    const ran: string[] = [];
    const extra: CiCheck = { id: "new-one", name: "New", command: "x" };
    const result = await runCiChecks({
      checks: [...CHECKS, extra],
      retries: 0,
      run: (c) => {
        ran.push(c.id);
        return ok();
      },
      runFixer: async () => {},
    });
    assert.equal(result.pass, true);
    assert.deepEqual(ran, [...CHECKS.map((c) => c.id), "new-one"]);
    assert.ok(ran.includes("secrets"));
  });

  it("sends a failing check to an agent and scans again, never to the owner", async () => {
    const fixed: string[] = [];
    let runs = 0;
    const result = await runCiChecks({
      checks: [{ id: "audit", name: "Audit", command: "a" }],
      retries: 2,
      run: () => (++runs === 1 ? { ok: false, tail: "vuln" } : ok()),
      runFixer: async (c, notes) => {
        fixed.push(`${c.id}:${notes}`);
      },
    });
    assert.equal(result.pass, true);
    assert.deepEqual(fixed, ["audit:vuln"]);
  });

  it("reports a check still failing after the agent retries", async () => {
    const result = await runCiChecks({
      checks: [{ id: "lint", name: "Lint", command: "l" }],
      retries: 1,
      run: () => ({ ok: false, tail: "bad" }),
      runFixer: async () => {},
    });
    assert.equal(result.pass, false);
    assert.match(result.summary, /Lint: bad/);
  });
});
