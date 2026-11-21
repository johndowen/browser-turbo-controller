import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  acceptanceCriteria,
  assumptionsLedgerGate,
  failureNotes,
  formatVerdict,
  type Gate,
  latestLedger,
  latestScreensSeen,
  latestTraceability,
  redBeforeGreenGate,
  riderScenariosGate,
  runGates,
  screensSeenGate,
  traceabilityGate,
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

const body = `## Acceptance criteria

- [ ] A test that passes without the change fails the gate
- [ ] Fixtures trip each rule

## Blocked by`;

describe("red-before-green gate", () => {
  it("fails a test that passes without the change", () => {
    const v = redBeforeGreenGate.check({
      issueId: "1",
      reviewComment: "",
      redRuns: [
        { file: "a.test.ts", failedWithoutChange: true },
        { file: "b.test.ts", failedWithoutChange: false },
      ],
    });
    assert.equal(v.pass, false);
    assert.match(v.reason, /b\.test\.ts/);
    assert.doesNotMatch(v.reason, /a\.test\.ts/);
  });
  it("passes when every test fails without the change", () => {
    assert.equal(
      redBeforeGreenGate.check({
        issueId: "1",
        reviewComment: "",
        redRuns: [{ file: "a.test.ts", failedWithoutChange: true }],
      }).pass,
      true,
    );
  });
});

describe("traceability gate", () => {
  const run = (traceComment: string) =>
    traceabilityGate.check({
      issueId: "1",
      reviewComment: "",
      ticketBody: body,
      traceComment,
    });
  it("fails a criterion with no named test", () => {
    const v = run(`Traceability:
- A test that passes without the change fails the gate | test: red gate fails passing test
- Fixtures trip each rule | test: none`);
    assert.equal(v.pass, false);
    assert.match(v.reason, /Fixtures trip each rule/);
  });
  it("fails a criterion missing from the table", () => {
    const v = run(`Traceability:
- A test that passes without the change fails the gate | test: x`);
    assert.equal(v.pass, false);
  });
  it("fails with no table at all", () => {
    assert.equal(run("").pass, false);
  });
  it("passes when every criterion has a named test", () => {
    assert.equal(
      run(`Traceability:
- A test that passes without the change fails the gate | test: x
- Fixtures trip each rule | test: y`).pass,
      true,
    );
  });
});

describe("rider-scenarios gate", () => {
  const seen = "Screens seen:\n- Ride at 390: seen";
  const check = (traceComment: string, reviewComment = seen) =>
    riderScenariosGate.check({ issueId: "1", reviewComment, traceComment });
  it("fails a Rider-facing feature with only a new Rider test", () => {
    const v = check("Traceability:\n- new Rider sees help | test: a");
    assert.equal(v.pass, false);
    assert.match(v.reason, /returning Rider/);
  });
  it("passes with both scenarios", () => {
    assert.equal(
      check(
        "Traceability:\n- new Rider sees help | test: a\n- returning Rider keeps plan | test: b",
      ).pass,
      true,
    );
  });
  it("ignores a change no Rider sees", () => {
    assert.equal(
      check("Traceability:\n- x | test: a", "Screens seen: none, logic only")
        .pass,
      true,
    );
  });
});

describe("latestTraceability", () => {
  it("picks the latest Traceability comment", () => {
    assert.equal(
      latestTraceability(["Traceability: a", "x", "Traceability: b"]),
      "Traceability: b",
    );
  });
});

describe("criteria discovery and matching (#558)", () => {
  const plain =
    "## Criteria\n\n- Finds what changed\n- Pairs again\n\n## Other\n- x";
  const gate = (ticketBody: string, traceComment = "") =>
    traceabilityGate.check({
      issueId: "1",
      reviewComment: "",
      ticketBody,
      traceComment,
    });
  it("reads plain bullets under ## Criteria", () => {
    assert.deepEqual(acceptanceCriteria(plain), [
      "Finds what changed",
      "Pairs again",
    ]);
  });
  it("reads plain bullets under ## Acceptance criteria", () => {
    assert.deepEqual(acceptanceCriteria("## Acceptance criteria\n- a b\n"), [
      "a b",
    ]);
  });
  it("never passes plain-bullet criteria without trace rows", () => {
    assert.equal(
      gate(plain, "Traceability:\n- Pairs again | test: t").pass,
      false,
    );
    assert.equal(gate(plain).pass, false);
  });
  it("passes plain-bullet criteria with a row each", () => {
    assert.equal(
      gate(
        plain,
        "Traceability:\n- Finds what changed | test: a\n- Pairs again | test: b",
      ).pass,
      true,
    );
  });
  it("says plainly that a ticket with no criteria has none, and passes", () => {
    const v = gate("## What to build\nx");
    assert.equal(v.pass, true);
    assert.match(v.reason, /lists no criteria/);
  });
  it("matches equivalent wording", () => {
    const v = gate(
      "## Acceptance criteria\n- [ ] Heart-rate Step's Lap is shown\n",
      "Traceability:\n- Heart-rate Step Lap is shown | test: t",
    );
    assert.equal(v.pass, true);
  });
  it("finds a ledger written inside another comment", () => {
    assert.equal(
      latestLedger([
        "Traceability:\n- a | test: b\nAssumptions ledger: none, ui only",
      ]),
      "Assumptions ledger: none, ui only",
    );
  });
});
