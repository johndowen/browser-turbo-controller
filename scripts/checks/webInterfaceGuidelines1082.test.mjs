import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";

const RULE =
  "Every screen follows Vercel's Web Interface Guidelines; the earlier design rules are retired";

it("1082-S1 UX_STANDARD.md is Vercel's Web Interface Guidelines and nothing else", () => {
  const s = readFileSync(".sandcastle/UX_STANDARD.md", "utf8");
  for (const h of [
    "Interactions",
    "Animations",
    "Layout",
    "Content",
    "Forms",
    "Performance",
    "Design",
  ]) {
    assert.match(s, new RegExp(`^#{2,3} ${h}\\s*$`, "m"), `heading ${h}`);
  }
  assert.ok(s.includes("https://vercel.com/design/guidelines"));
  assert.ok(
    s.includes("https://github.com/vercel-labs/web-interface-guidelines"),
  );
  assert.match(s, /MIT/);
  for (const n of [
    "24 px",
    "44 px",
    "16 px",
    "150–300 ms",
    "300–500 ms",
    "500 ms",
    "5 seconds",
  ]) {
    assert.ok(s.includes(n), n);
  }
  for (const old of [
    /one primary action/i,
    /two lines/i,
    /disclosure/i,
    /collapsible section/i,
    /single column/i,
    /side-by-side panes/i,
    /empty state names/i,
    /component catalogue/i,
    /^## Keyboard and focus/m,
    /^## Navigation/m,
  ]) {
    assert.doesNotMatch(s, old, String(old));
  }
});

it("1082-S2 CLAUDE.md, owner-rules doc and guardrails carry the Vercel rule", () => {
  const claude = readFileSync("CLAUDE.md", "utf8");
  const ux = claude.split(/^## UX standard\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  assert.match(ux, /Vercel's Web Interface Guidelines/);
  assert.ok(ux.includes(".sandcastle/UX_STANDARD.md"));
  assert.ok(claude.includes(RULE));
  assert.ok(readFileSync("docs/owner-rules.md", "utf8").includes(RULE));
  const g = JSON.parse(readFileSync("scripts/checks/guardrails.json", "utf8"));
  const list = Array.isArray(g)
    ? g
    : (g.guardrails ?? g.rules ?? Object.values(g).find(Array.isArray));
  const e = list.find((x) => x.name === RULE);
  assert.ok(e);
  assert.equal(e.kind, "prose");
});
