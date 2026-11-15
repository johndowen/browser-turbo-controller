import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

test("the encryption key is read from the environment only, in no committed file", () => {
  const files = execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split("\n")
    .filter((f) => f && !/\.(png|jpg|ico|woff2?)$/.test(f));
  const offenders = files.filter((f) => {
    try {
      const text = execFileSync("git", ["show", `:${f}`], {
        encoding: "utf8",
        maxBuffer: 50_000_000,
      });
      return /TOKEN_KEYS\s*[=:]\s*["']?\d+:[A-Za-z0-9+/]{40,}/.test(text);
    } catch {
      return false;
    }
  });
  assert.deepEqual(offenders, []);
});
