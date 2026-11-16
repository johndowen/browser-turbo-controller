import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  failureNotes,
  formatVerdict,
  type Gate,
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
