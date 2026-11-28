import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { doorOfFiles } from "../../node_modules/@johndowen/software-factory/factory/scripts/ci/door.mjs";

describe("this project's door rules, read from factory.settings.json", () => {
  it("decides the hosting and sign-in files one-way, as before the rules moved", () => {
    for (const f of ["vercel.json", ".vercel/project.json", "api/clerk.ts"]) {
      assert.equal(doorOfFiles([f]).door, "one-way", f);
    }
    assert.equal(
      doorOfFiles(["vercel.json"]).reasons[0].why,
      "changes deployment settings",
    );
    assert.equal(
      doorOfFiles(["api/clerk.ts"]).reasons[0].why,
      "changes the sign-in provider's configuration",
    );
  });
  it("keeps ordinary files two-way", () => {
    assert.equal(doorOfFiles(["packages/web/src/a.ts"]).door, "two-way");
  });
});
