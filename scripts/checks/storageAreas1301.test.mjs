import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { storageDocProblems, storageKeysWritten } from "./storageRules.mjs";

const DEVICE = "browser-turbo-controller-device-store";
describe("1301 storage areas", () => {
  it("1301-S3 the device store database is a key and is documented", () => {
    const src = readFileSync("packages/web/src/deviceStore.ts", "utf8");
    const doc = readFileSync("docs/storage.md", "utf8");
    assert.ok(storageKeysWritten(src).has(DEVICE));
    for (const n of [
      DEVICE,
      "browser-turbo-controller@<account id>",
      `${DEVICE}@<account id>`,
    ])
      assert.ok(doc.includes(`\`${n}\``), n);
    const without = doc
      .split("\n")
      .filter((l) => !l.includes(`\`${DEVICE}\``))
      .join("\n");
    const problems = storageDocProblems(without, [["deviceStore.ts", src]]);
    assert.ok(problems.some((p) => p.includes("deviceStore.ts")));
  });
});
