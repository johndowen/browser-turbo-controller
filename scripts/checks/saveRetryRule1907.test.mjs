import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { projectChecks } from "./projectLayer.mjs";

const mod = await import("./saveRetryRule.mjs").catch(() => ({}));
const { saveRetryProblems = () => ["missing"] } = mod;

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === "node_modules"
      ? []
      : e.isDirectory()
        ? walk(join(dir, e.name))
        : [join(dir, e.name)],
  );
const ctx = { list: (d) => walk(d), read: (f) => readFileSync(f, "utf8") };

const S = {
  "1980-S1": [
    [
      "packages/web/src/sample.ts",
      'import { saveWithTries } from "@turbo/core";\nconst r = await saveWithTries(() => fetch("/api/x", { method: "PUT" }), { wait });\n',
    ],
  ],
  "1980-S2": [
    [
      "packages/core/src/sample.ts",
      'import { triesLeft as left } from "@turbo/core";\nlet n = 0;\nwhile (left(n)) {\n  await fetcher("/api/y", { method: "POST" });\n  n += 1;\n}\n',
    ],
  ],
  "1980-S3": [
    [
      "packages/web/src/ridesQueue.ts",
      'for (const entry of queue) {\n  const r = await fetch("/api/rides", { method: "PUT" });\n  if (!r.ok) entry.failures += 1;\n}\n',
    ],
    [
      "packages/web/src/spotifyPlayer.ts",
      'let backoffMs = 1000;\nawait fetch("https://api.spotify.com/v1/me/player/play", { method: "PUT" });\nbackoffMs = Math.min(backoffMs * 2, 30000);\n',
    ],
    [
      "packages/web/src/signIn.ts",
      "let tries = 0;\nwhile (tries < 3) {\n  tries++;\n  if (await client.token()) break;\n}\n",
    ],
  ],
};

describe("1980 the save retry rule", () => {
  it("1980-S1 a save through saveWithTries is named on both lines", () => {
    const out = saveRetryProblems(S["1980-S1"]);
    expect(out).toHaveLength(2);
    const f = "packages/web/src/sample.ts";
    expect(out[0]).toContain(`${f}:1`);
    expect(out[1]).toContain(`${f}:2`);
    for (const o of out) {
      expect(o).toContain("save-retry-rule");
      expect(o).toContain("sent once");
    }
  });
  it("1980-S2 an aliased triesLeft import is named", () => {
    const out = saveRetryProblems(S["1980-S2"]);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("packages/core/src/sample.ts:1");
    expect(out[0]).toContain("save-retry-rule");
  });
  it("1980-S3 queue counts, Spotify playback and sign-in tries pass", () => {
    expect(saveRetryProblems(S["1980-S3"])).toEqual([]);
  });
});

describe("1907-S4 this repository", () => {
  it("1907-S4 the check passes and the ledger names it", () => {
    const check = projectChecks.find((c) => c.name === "save-retry-rule");
    expect(check?.run(ctx)).toEqual([]);
    const rows = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    );
    const list = Array.isArray(rows) ? rows : (rows.rules ?? rows.guardrails);
    expect(list.some((r) => r.check === "save-retry-rule")).toBe(true);
  });
});
