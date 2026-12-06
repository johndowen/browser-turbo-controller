import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("968 the Port dashboard files are removed", () => {
  it("968-S1 no port folder, port workflows or scratch-org doc remain", () => {
    for (const f of [
      "port",
      ".github/workflows/port-apply.yml",
      ".github/workflows/port-check.yml",
      ".github/workflows/port-drift.yml",
      "docs/port-scratch-org.md",
    ]) {
      assert.equal(existsSync(f), false, `${f} should not exist`);
    }
  });

  it("968-S2 factoryAreas does not name port/", () => {
    const s = JSON.parse(readFileSync("factory.settings.json", "utf8"));
    assert.ok(!(s.factoryAreas ?? []).includes("port/"));
  });
});
