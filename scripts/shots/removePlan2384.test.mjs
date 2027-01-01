import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("2384-S2 the remove-plan shots scenario holds the long-name plan and two steps", () => {
  assert.equal(
    existsSync(new URL("./scenarios/remove-plan.json", import.meta.url)),
    true,
  );
  const s = JSON.parse(
    readFileSync(
      new URL("./scenarios/remove-plan.json", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(s.plans, [
    {
      date: "2026-06-16",
      name: "Sweet spot builder with a long name",
      text: "-1h 60%",
      load: 40,
      createdWith: "Claude",
      planName: "Build to spring",
    },
  ]);
  assert.deepEqual(s.steps, [
    { click: "Calendar" },
    { shot: "remove-plan-calendar" },
  ]);
});

test("2384-S3 the glossary baseline no longer excuses Remove plan or Keep plan", () => {
  const text = readFileSync(
    new URL("../checks/glossary-baseline.txt", import.meta.url),
    "utf8",
  );
  assert.equal(
    text
      .split("\n")
      .some((l) => l.includes("Remove plan") || l.includes("Keep plan")),
    false,
  );
});
