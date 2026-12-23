import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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

  it("1782-S2 the shot fixture has no season plan and the scenario never clicks a missing goal button", () => {
    const fixture = readFileSync(
      new URL("./fixture.json", import.meta.url),
      "utf8",
    );
    assert.doesNotMatch(fixture, /seasonPlan|season-plan/i);
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /Add another goal/);
    assert.match(text, /Add another event/);
  });

  it("1782-S3 the scenario change touches only the scenario file and its test", () => {
    const files = execFileSync(
      "git",
      ["show", "--name-only", "--format=", "11ac202f"],
      { encoding: "utf8" },
    )
      .split("\n")
      .filter(Boolean);
    assert.deepEqual(files.sort(), [
      "scripts/shots/scenarios/season-plan-goals.json",
      "scripts/shots/scenarios1782.test.mjs",
    ]);
  });

  it("1782-S4 the other shot scenarios are left unchanged by the scenario commit", () => {
    const files = execFileSync(
      "git",
      ["show", "--name-only", "--format=", "11ac202f"],
      { encoding: "utf8" },
    );
    assert.doesNotMatch(files, /packages\/|shots\.mjs|package\.json/);
  });
});
