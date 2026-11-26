import { spawnSync } from "node:child_process";
import { CHECKS } from "./checks.mjs";

const args = process.argv.slice(2);
if (args.includes("--list")) {
  for (const c of CHECKS) console.log(`${c.id}\t${c.command}`);
  process.exit(0);
}
const skipAt = args.indexOf("--skip");
const skipped = skipAt >= 0 ? args.splice(skipAt, 2).slice(1) : [];
const unknown = [...args, ...skipped].filter(
  (a) => !CHECKS.some((c) => c.id === a),
);
if (unknown.length > 0) {
  console.error(`Unknown check: ${unknown.join(", ")}`);
  process.exit(2);
}
const chosen = (
  args.length > 0 ? CHECKS.filter((c) => args.includes(c.id)) : CHECKS
).filter((c) => !skipped.includes(c.id));

const results = [];
for (const check of chosen) {
  console.log(`\n=== ${check.name}: ${check.command}`);
  const started = Date.now();
  const done = spawnSync(check.command, {
    shell: true,
    stdio: "inherit",
    env: { ...process.env, ...check.env },
  });
  const seconds = Math.round((Date.now() - started) / 1000);
  results.push({ check, ok: done.status === 0, seconds });
}

console.log("\nCI checks:");
for (const { check, ok, seconds } of results)
  console.log(`  ${ok ? "pass" : "FAIL"}  ${check.name} (${seconds}s)`);
const failed = results.filter((r) => !r.ok);
if (failed.length > 0) {
  console.error(
    `${failed.length} check(s) failed: ${failed.map((r) => r.check.id).join(", ")}`,
  );
  process.exit(1);
}
