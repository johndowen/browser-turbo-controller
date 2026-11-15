import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

test("the core package does not import the sign-in library", () => {
  const core = join(import.meta.dirname, "../../packages/core");
  const src = join(core, "src");
  const offenders = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts"))
    .filter((f) => /["']@clerk\//.test(readFileSync(join(src, f), "utf8")));
  assert.deepEqual(offenders, []);
  assert.ok(
    !readFileSync(join(core, "package.json"), "utf8").includes("@clerk"),
  );
});
