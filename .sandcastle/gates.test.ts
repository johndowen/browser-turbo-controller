import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  failureNotes,
  formatVerdict,
  type Gate,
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
