import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { configProjects, platformProblems } from "./platforms.mjs";

const ledger = (supported, unsupported = []) =>
  JSON.stringify([{ check: "platforms", supported, unsupported }]);
const ok = ledger(
  [
    { platform: "Phone", project: "phone" },
    { platform: "Desktop", project: "desktop" },
  ],
  [{ platform: "iPhone Safari", reason: "no webkit project" }],
);

describe("platformProblems", () => {
  it("passes a matching fixture", () => {
    assert.deepEqual(platformProblems(ok, ["phone", "desktop"]), []);
  });
  it("fails a supported platform with no project", () => {
    const found = platformProblems(ok, ["phone"]);
    assert.equal(found.length, 1);
    assert.match(found[0], /Desktop/);
  });
  it("fails a project for a platform not on the list", () => {
    const found = platformProblems(ok, ["phone", "desktop", "webkit"]);
    assert.equal(found.length, 1);
    assert.match(found[0], /webkit/);
  });
  it("fails an unsupported platform with no reason", () => {
    const bad = ledger(
      [{ platform: "P", project: "phone" }],
      [{ platform: "X" }],
    );
    assert.equal(platformProblems(bad, ["phone"]).length, 1);
  });
});

describe("configProjects", () => {
  it("reads project names", () => {
    const src =
      'x({\n  projects: [\n    { name: "a" },\n    { name: "b" },\n  ],\n});';
    assert.deepEqual(configProjects(src), ["a", "b"]);
  });
});
