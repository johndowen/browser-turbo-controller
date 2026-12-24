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

describe("1907-S1 a save that counts its tries", () => {
  it("1907-S1 fails and names the line, saveWithTries and the module", () => {
    const f = "packages/web/src/sample.ts";
    const out = saveRetryProblems([
      [
        f,
        'let tries = 0;\nawait fetch("/api/x", { method: "PUT" });\ntries++;\n',
      ],
    ]);
    expect(out).toHaveLength(1);
    for (const t of [
      `${f}:3`,
      "saveWithTries",
      "packages/core/src/saveModule.ts",
    ])
      expect(out[0]).toContain(t);
  });
});

describe("1907-S2 a save that keeps its own wait", () => {
  it("1907-S2 fails and names the line of the wait", () => {
    const f = "packages/core/src/sample.ts";
    const out = saveRetryProblems([
      [
        f,
        'const backoffMs = (n: number) => 1000 * 2 ** n;\nawait fetcher("/api/y", { method: "DELETE" });\n',
      ],
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain(`${f}:1`);
  });
});

describe("1907-S3 what is not refused", () => {
  it("1907-S3 a module save, Spotify playback and a count with no save pass", () => {
    expect(
      saveRetryProblems([
        [
          "packages/web/src/ok.ts",
          'const r = await saveWithTries(() => fetch("/api/x", { method: "PUT" }), { wait });\n',
        ],
        [
          "packages/web/src/spotifyPlayer.ts",
          'let backoffMs = 1000;\nawait fetch("https://api.spotify.com/v1/me/player/play", { method: "PUT" });\nbackoffMs = backoffMs * 2;\n',
        ],
        ["packages/web/src/plain.ts", "let tries = 0;\ntries++;\n"],
      ]),
    ).toEqual([]);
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
