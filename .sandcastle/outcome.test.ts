import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  createLimitWatch,
  describeOutcome,
  type FactoryOutcome,
  parseOutcome,
  readOutcome,
  writeOutcome,
} from "./outcome.ts";

describe("outcome record", () => {
  it("round-trips every outcome through the state file", () => {
    const file = join(mkdtempSync(join(tmpdir(), "outcome-")), "o.json");
    const all: FactoryOutcome[] = [
      { kind: "all-done" },
      { kind: "tickets-failed", failed: 2 },
      { kind: "usage-limit", resetAt: "2026-01-01T02:00:00.000Z" },
      { kind: "usage-limit" },
      { kind: "needs-owner", reason: "preflight" },
      { kind: "interrupted", reason: "killed" },
    ];
    for (const o of all) {
      writeOutcome(file, o);
      assert.deepEqual(readOutcome(file), o);
    }
  });
  it("a missing, unreadable or partial record is an interrupted loop and says so", () => {
    const dir = mkdtempSync(join(tmpdir(), "outcome-"));
    const missing = readOutcome(join(dir, "none.json"));
    assert.equal(missing.kind, "interrupted");
    const bad = join(dir, "bad.json");
    writeFileSync(bad, "{not json");
    assert.equal(readOutcome(bad).kind, "interrupted");
    assert.equal(parseOutcome({ kind: "tickets-failed" }).kind, "interrupted");
    assert.equal(parseOutcome({ kind: "nonsense" }).kind, "interrupted");
    assert.equal(
      parseOutcome({ kind: "usage-limit", resetAt: "x" }).kind,
      "interrupted",
    );
    assert.match(describeOutcome(missing), /interrupted.*no readable/i);
  });
  it("describes the typed outcome for status", () => {
    assert.match(
      describeOutcome({
        kind: "usage-limit",
        resetAt: "2026-01-01T02:00:00.000Z",
      }),
      /usage limit.*2026-01-01T02:00:00.000Z/,
    );
    assert.match(
      describeOutcome({ kind: "tickets-failed", failed: 2 }),
      /2 ticket/,
    );
  });
});

describe("agent limit signal", () => {
  const rejected = (resetsAt?: number) =>
    JSON.stringify({
      type: "rate_limit_event",
      rate_limit_info: { status: "rejected", resetsAt },
    });
  it("a rejected rate-limit event from the agent is a usage limit with its reset time", () => {
    const w = createLimitWatch();
    w.observe(rejected(1_767_232_800));
    assert.deepEqual(w.limit(), { resetAt: "2026-01-01T02:00:00.000Z" });
  });
  it("a rejected event without a reset time is still a limit", () => {
    const w = createLimitWatch();
    w.observe(rejected());
    assert.deepEqual(w.limit(), {});
  });
  it("text that merely mentions a usage limit is not a limit", () => {
    const w = createLimitWatch();
    w.observe(
      JSON.stringify({
        type: "result",
        is_error: true,
        result: "gate failed: usage limit, rate limit, limit reached",
      }),
    );
    w.observe("usage limit reached");
    w.observe(
      JSON.stringify({
        type: "rate_limit_event",
        rate_limit_info: { status: "allowed" },
      }),
    );
    assert.equal(w.limit(), undefined);
  });
});
