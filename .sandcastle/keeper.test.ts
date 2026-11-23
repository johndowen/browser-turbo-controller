import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createReporter } from "./keeper.ts";

describe("supervisor reports to the service manager", () => {
  it("the supervisor reports to the service manager while the log is making progress", () => {
    let at = 0;
    let reports = 0;
    const r = createReporter({
      now: () => at,
      silenceMs: 1000,
      notifyAlive: () => {
        reports++;
      },
    });
    at = 500;
    r.sawOutput("working");
    at = 1200;
    assert.equal(r.tick(), true);
    assert.equal(reports, 1);
  });

  it("the supervisor stops reporting when the watchdog finds a stuck step it cannot clear", () => {
    let reports = 0;
    const r = createReporter({
      now: () => 0,
      notifyAlive: () => {
        reports++;
      },
    });
    r.sawOutput("watchdog failed: ticket #1 marked failed: x twice");
    assert.equal(r.tick(), false);
    assert.equal(reports, 0);
  });

  it("the supervisor stops reporting when the log goes quiet", () => {
    let at = 0;
    const r = createReporter({
      now: () => at,
      silenceMs: 1000,
      notifyAlive() {},
    });
    at = 1000;
    assert.equal(r.tick(), false);
  });
});
