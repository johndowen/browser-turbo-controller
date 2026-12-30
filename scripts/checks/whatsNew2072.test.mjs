import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ledgerCheckNames, projectChecks } from "./projectLayer.mjs";

const mod = await import("./whatsNewRule.mjs").catch(() => ({}));
const { whatsNewProblems = () => ["missing"], riderSourceHash = () => "" } =
  mod;

const A = "a".repeat(64);
const B = "b".repeat(64);
const item = (text) =>
  `  { id: "x", date: "2026-12-26", kind: "feature", text: "${text}" },\n`;
const head = `export const RIDER_SOURCE = "${A}";\nexport const WHATS_NEW = [\n`;
const base = `${head}${item("You can ride a past Ride again.")}];\n`;

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === "node_modules"
      ? []
      : e.isDirectory()
        ? walk(join(dir, e.name))
        : [join(dir, e.name)],
  );
const ctx = { list: (d) => walk(d), read: (f) => readFileSync(f, "utf8") };

describe("2072-S1 a changed fingerprint", () => {
  it("2072-S1 names the file, the change and the new hash; equal passes", () => {
    const out = whatsNewProblems(base, B);
    expect(out).toHaveLength(1);
    for (const t of [
      "packages/web/src/whatsNew.ts",
      "what a Rider sees has changed",
      B,
    ])
      expect(out[0]).toContain(t);
    expect(whatsNewProblems(base, A)).toEqual([]);
  });
});

describe("2072-S2 sentences and a missing fingerprint", () => {
  it("2072-S2 names each bad sentence and a missing RIDER_SOURCE", () => {
    const bad = [
      "Fixed #2061 on the Ride page.",
      "See RideHistory.tsx for Laps.",
      "A pull request for Laps.",
      "No full stop",
    ];
    const src = `${head}${item("You can ride a past Ride again.")}${bad.map(item).join("")}];\n`;
    const out = whatsNewProblems(src, A);
    expect(out).toHaveLength(4);
    for (const [k, t] of bad.entries()) expect(out[k]).toContain(t);
    expect(out.some((p) => p.includes("You can ride a past Ride again."))).toBe(
      false,
    );
    const none = whatsNewProblems(base.split("\n").slice(1).join("\n"), A);
    expect(none).toHaveLength(1);
    expect(none[0]).toContain("RIDER_SOURCE");
  });
});

describe("2072-S3 the fingerprint", () => {
  it("2072-S3 ignores order and follows content", () => {
    const x = ["packages/web/src/B.tsx", "b"];
    const y = ["packages/web/src/a.css", "a"];
    const want = createHash("sha256")
      .update("packages/web/src/B.tsx\nb\npackages/web/src/a.css\na\n")
      .digest("hex");
    expect(riderSourceHash([x, y])).toBe(want);
    expect(riderSourceHash([y, x])).toBe(want);
    expect(riderSourceHash([[x[0], "c"], y]) === want).toBe(false);
  });
});

describe("2072-S4 this repository", () => {
  it("2072-S4 the whats-new check passes and the ledger carries it", () => {
    const check = projectChecks.find((c) => c.name === "whats-new");
    expect(check?.run(ctx)).toEqual([]);
    expect(ledgerCheckNames).toContain("whats-new");
    const entries = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    ).filter((e) => e.check === "whats-new");
    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe("mechanical");
    expect(entries[0].incident).toContain("#2002");
  });
});

describe("2295-S3 titles", () => {
  it("2295-S3 a recent item needs a title of at most 40 characters", () => {
    const line = (o) => `  ${o},\n`;
    const src = `${head}${line('{ id: "a", date: "2026-12-29", kind: "feature", text: "A." }')}${line('{ id: "b", date: "2026-12-30", kind: "fix", title: "A title that is far too long to read at a glance", text: "B." }')}${line('{ id: "c", date: "2026-12-30", kind: "fix", title: "Fine", text: "C." }')}${line('{ id: "d", date: "2026-12-28", kind: "feature", text: "D." }')}];\n`;
    expect(whatsNewProblems(src, A)).toEqual([
      'packages/web/src/whatsNew.ts: "a" has no title',
      'packages/web/src/whatsNew.ts: title "A title that is far too long to read at a glance" is longer than 40 characters',
    ]);
  });
});
