import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("1606-S1 wrangler.toml turns Workers Logs on and samples every request", () => {
  const toml = readFileSync(
    new URL("./wrangler.toml", import.meta.url),
    "utf8",
  );
  const table =
    /^\[observability\]\s*\n((?:(?!\[).*\n?)*)/m.exec(toml)?.[1] ?? "";
  assert.match(table, /^enabled\s*=\s*true\s*$/m);
  assert.match(table, /^head_sampling_rate\s*=\s*1\s*$/m);
});
