import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assumptionsLedgerGate,
  failureNotes,
  formatVerdict,
  type Gate,
  latestLedger,
  latestScreensSeen,
  runGates,
  screensSeenGate,
} from "./gates.ts";

const failingReview = `Screens seen:
- Ride at 390: seen, fills its card
- Ride at 1280: not rendered, covered by code reading only`;

const passingReview = `Screens seen:
- Ride at 390: seen, fills its card
- Ride at 1280: seen, no clipping
Filed: none`;

describe("screens-seen gate", () => {
  it("fails a review listing a state as not rendered", () => {
    const [verdict] = runGates({ issueId: "1", reviewComment: failingReview });
    assert.equal(verdict?.pass, false);
    assert.match(verdict?.reason ?? "", /Ride at 1280/);
  });
  it("passes a review listing every state as seen", () => {
    const [verdict] = runGates({ issueId: "1", reviewComment: passingReview });
    assert.equal(verdict?.pass, true);
  });
  it("fails when there is no review comment", () => {
    assert.equal(
      screensSeenGate.check({ issueId: "1", reviewComment: "" }).pass,
      false,
    );
  });
});

describe("runGates", () => {
  it("runs a further registered gate without any change to the loop", () => {
    const extra: Gate = {
      name: "extra",
      check: () => ({ pass: false, reason: "nope" }),
    };
    const verdicts = runGates({ issueId: "1", reviewComment: passingReview }, [
      screensSeenGate,
      extra,
    ]);
    assert.deepEqual(
      verdicts.map((v) => [v.gate, v.pass]),
      [
        ["screens-seen", true],
        ["extra", false],
      ],
    );
    assert.match(failureNotes(verdicts), /Gate extra failed: nope/);
  });
});

describe("log and comments", () => {
  it("formats a verdict with its reason", () => {
    assert.equal(
      formatVerdict("7", { gate: "g", pass: false, reason: "why" }),
      "verdict #7 g FAIL: why",
    );
  });
  it("picks the latest Screens seen comment", () => {
    assert.equal(
      latestScreensSeen(["hi", "Screens seen: a", "Screens seen: b"]),
      "Screens seen: b",
    );
    assert.equal(latestScreensSeen(["hi"]), "");
  });
});

const check = (ledgerComment?: string) =>
  assumptionsLedgerGate.check({
    issueId: "1",
    reviewComment: "",
    ledgerComment,
  });

const lifecycleOk = `- new: test: signup.spec.ts first-time Rider
- returning: test: signup.spec.ts returning Rider
- expired: n/a: sessions never expire
- revoked: test: signup.spec.ts revoked Rider`;

describe("assumptions-ledger gate", () => {
  it("fails with no ledger comment", () => {
    assert.equal(check("").pass, false);
    assert.equal(check(undefined).pass, false);
  });
  it("passes an explicit none", () => {
    assert.equal(check("Assumptions ledger: none, UI only").pass, true);
  });
  it("fails an unproven entry", () => {
    const r = check("Assumptions ledger:\n- scope needed | unproven");
    assert.equal(r.pass, false);
    assert.match(r.reason, /scope needed/);
  });
  it("passes entries proven by a named test or live check", () => {
    const r = check(
      "Assumptions ledger:\n- a | test: a.test.ts case\n- b | live check: curl the API",
    );
    assert.equal(r.pass, true);
  });
  it("needs all four lifecycle states for identity tickets", () => {
    const head =
      "Assumptions ledger:\nTouches: identity\n- a | test: a.test.ts";
    assert.equal(check(`${head}\n${lifecycleOk}`).pass, true);
    const r = check(`${head}\n- returning: test: x`);
    assert.equal(r.pass, false);
    assert.match(r.reason, /'new'/);
    assert.match(r.reason, /'revoked'/);
  });
  it("fails a fake where every Rider already exists (no new Rider test)", () => {
    const r = check(
      `Assumptions ledger:\nTouches: accounts\n- a | test: a.test.ts\n- new: unproven, fake only has existing Riders\n- returning: test: x\n- expired: test: y\n- revoked: test: z`,
    );
    assert.equal(r.pass, false);
    assert.match(r.reason, /'new'/);
  });
  it("picks the latest ledger comment", () => {
    assert.equal(
      latestLedger(["Assumptions ledger: a", "x", "Assumptions ledger: b"]),
      "Assumptions ledger: b",
    );
  });
});
