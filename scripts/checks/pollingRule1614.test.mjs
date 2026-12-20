import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { projectChecks } from "./projectLayer.mjs";

const mod = await import("./pollingRule.mjs").catch(() => ({}));
const { pollingProblems = () => ["missing"], pollingFindings = () => [] } = mod;
const P = "packages/web/src/sample.ts";

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === "node_modules"
      ? []
      : e.isDirectory()
        ? walk(join(dir, e.name))
        : [join(dir, e.name)],
  );
const ctx = { list: (d) => walk(d), read: (f) => readFileSync(f, "utf8") };

describe("1614-S1 a bare polling loop", () => {
  it("1614-S1 fails and names all three missing parts", () => {
    const out = pollingProblems([
      [P, 'while (true) {\n  await fetch("/api/x");\n}\n'],
    ]);
    expect(out).toHaveLength(1);
    for (const t of [`${P}:1`, "backoff", "give-up limit", "hidden-tab pause"])
      expect(out[0]).toContain(t);
  });
});

describe("1614-S2 a loop with backoff and a give-up limit", () => {
  it("1614-S2 fails only on the hidden-tab pause", () => {
    const out = pollingProblems([
      [
        P,
        'const GIVE_UP_MS = 60000;\nconst wait = (n) => 1000 * 2 ** n;\nconst id = setInterval(() => fetch("/api/x"), wait(0));\n',
      ],
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain(`${P}:3`);
    expect(out[0]).toContain("hidden-tab pause");
    expect(out[0].includes("backoff")).toBe(false);
    expect(out[0].includes("give-up limit")).toBe(false);
  });
});

describe("1614-S3 this repository", () => {
  it("1614-S3 webrtcLink is found and passes; the check passes", () => {
    const f = "packages/web/src/webrtcLink.ts";
    const src = readFileSync(f, "utf8");
    expect(pollingFindings(f, src).map((x) => x.line)).toContain(250);
    expect(pollingProblems([[f, src]])).toEqual([]);
    const check = projectChecks.find((c) => c.name === "polling-rule");
    expect(check?.run(ctx)).toEqual([]);
  });
});

describe("1614-S4 the ledger", () => {
  it("1614-S4 links the rule to its check and test", () => {
    const rows = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    );
    const list = Array.isArray(rows) ? rows : (rows.rules ?? rows.guardrails);
    const e = list.find((r) => r.check === "polling-rule");
    expect(e?.kind).toBe("mechanical");
    expect(e?.incident).toContain("#1595");
    expect(e?.incident).toContain("scripts/checks/pollingRule1614.test.mjs");
  });
});
