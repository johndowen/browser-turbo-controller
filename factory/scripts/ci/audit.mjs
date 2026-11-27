import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const HIGH = new Set(["high", "critical"]);

export function auditVerdict(advisories, exceptions, today) {
  const failures = [];
  const waived = [];
  for (const adv of advisories) {
    if (!HIGH.has(adv.severity)) continue;
    const exception = exceptions.find((e) => e.advisory === adv.id);
    if (!exception) {
      failures.push(
        `${adv.id} (${adv.module}, ${adv.severity}) has no fix or exception.`,
      );
    } else if (exception.expires < today) {
      failures.push(
        `${adv.id} exception expired on ${exception.expires}; see ${exception.ticket} and remove it or renew it deliberately.`,
      );
    } else {
      waived.push(
        `${adv.id} waived until ${exception.expires} (${exception.ticket})`,
      );
    }
  }
  return { ok: failures.length === 0, failures, waived };
}

export function exceptionsOf(settings, readJson) {
  const path = settings.audit?.exceptions;
  return path ? readJson(path) : [];
}

function main() {
  const exceptions = exceptionsOf(
    JSON.parse(readFileSync("factory.settings.json", "utf8")),
    (path) => JSON.parse(readFileSync(path, "utf8")),
  );
  const run = spawnSync("pnpm", ["audit", "--audit-level", "high", "--json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  let report;
  try {
    report = JSON.parse(run.stdout);
  } catch {
    console.error(`audit: pnpm audit gave no readable report.\n${run.stderr}`);
    process.exit(1);
  }
  const advisories = Object.values(report.advisories ?? {}).map((a) => ({
    id: a.github_advisory_id,
    module: a.module_name,
    severity: a.severity,
  }));
  const today = new Date().toISOString().slice(0, 10);
  const verdict = auditVerdict(advisories, exceptions, today);
  for (const line of verdict.waived) console.log(`audit: ${line}`);
  for (const line of verdict.failures) console.error(`audit: ${line}`);
  process.exit(verdict.ok ? 0 : 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
