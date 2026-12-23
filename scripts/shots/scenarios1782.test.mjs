import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const file = new URL("./scenarios/season-plan-goals.json", import.meta.url);

describe("1782", () => {
  it("1782-S1 season-plan-goals drives the season steps", () => {
    const steps = JSON.parse(readFileSync(file, "utf8")).steps;
    assert.deepEqual(steps, [
      { click: "Settings" },
      { click: { css: "summary:has(h3:text-is('Season plan'))" } },
      { click: "Plan your season" },
      { click: { css: "label:has-text('A race or event on a date')" } },
      { click: "Next" },
      { shot: "season-plan-one-goal" },
      { click: "Add another event" },
      { shot: "season-plan-two-goals" },
    ]);
  });
});
