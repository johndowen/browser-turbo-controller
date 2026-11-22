import { runSecretScan } from "./secretScan.ts";

export type CiCheck = { id: string; name: string; command: string };

export type CiChecksDeps = {
  checks: CiCheck[];
  skip?: string[];
  retries: number;
  run: (check: CiCheck) => { ok: boolean; tail: string };
  runFixer: (check: CiCheck, notes: string) => Promise<void>;
  log?: (line: string) => void;
};

export async function runCiChecks(
  deps: CiChecksDeps,
): Promise<{ pass: boolean; summary: string }> {
  const failures: string[] = [];
  for (const check of deps.checks) {
    if (deps.skip?.includes(check.id)) continue;
    deps.log?.(`CI check: ${check.name}`);
    const result = await runSecretScan({
      retries: deps.retries,
      log: deps.log,
      scan: () => deps.run(check),
      runFixer: (notes) => deps.runFixer(check, notes),
    });
    if (!result.pass) failures.push(`${check.name}: ${result.summary}`);
  }
  return { pass: failures.length === 0, summary: failures.join("\n") };
}
