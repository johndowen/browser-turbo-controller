const SHARDS = 4;

export function browserSuiteEnabled(setting: string | undefined): boolean {
  return /^(on|1|true|yes)$/i.test((setting ?? "").trim());
}

export const CI_IS_THE_GATE =
  "Browser suite: not run here, the pull request's CI is the gate.";

export type ShardResult = { shard: number; ok: boolean; tail: string };

const LAUNCH_ERROR =
  /error while loading shared libraries|cannot open shared object file|browserType\.launch|Executable doesn't exist|Host system is missing dependencies|Failed to launch/i;

export function isBrowserLaunchFailure(tail: string): boolean {
  return LAUNCH_ERROR.test(tail);
}

export function shardDirs(shard: number): {
  results: string;
  report: string;
} {
  return {
    results: `test-results-${shard}`,
    report: `playwright-report-${shard}`,
  };
}

export function shardCommand(
  kind: "docker" | "seatbelt" | "bwrap",
  image: string,
  workspace: string,
  shard: number,
  total: number,
  port: number,
): { command: string; args: string[] } {
  const playwrightArgs = ["test", `--shard=${shard}/${total}`];
  if (kind !== "docker")
    return { command: "pnpm", args: ["exec", "playwright", ...playwrightArgs] };
  const dirs = shardDirs(shard);
  return {
    command: "docker",
    args: [
      "run",
      "--rm",
      "-v",
      `${workspace}:/home/agent/workspace`,
      "-w",
      "/home/agent/workspace",
      "-e",
      "E2E_REUSE_BUILD=1",
      "-e",
      `E2E_PORT=${port}`,
      "-e",
      `PLAYWRIGHT_HTML_OUTPUT_DIR=${dirs.report}`,
      "-e",
      `E2E_OUTPUT_DIR=${dirs.results}`,
      "--entrypoint",
      "pnpm",
      image,
      "exec",
      "playwright",
      ...playwrightArgs,
    ],
  };
}

export type BrowserSuiteDeps = {
  runShards: (total: number) => Promise<ShardResult[]>;
  runFixer: (notes: string) => Promise<void>;
  retries: number;
  log?: (line: string) => void;
};

function failureSummary(results: ShardResult[]): string {
  return results
    .filter((r) => !r.ok)
    .map(
      (r) =>
        `Shard ${r.shard} of ${results.length} failed (results in ${shardDirs(r.shard).results}):\n${r.tail}`,
    )
    .join("\n\n");
}

export async function runBrowserSuite(
  deps: BrowserSuiteDeps,
): Promise<{ pass: boolean; summary: string; environment?: boolean }> {
  let summary = "";
  for (let attempt = 0; attempt <= deps.retries; attempt++) {
    const results = await deps.runShards(SHARDS);
    summary = failureSummary(results);
    if (results.every((r) => r.ok)) {
      deps.log?.(`Browser suite: all ${SHARDS} shards passed`);
      return { pass: true, summary: "" };
    }
    deps.log?.(`Browser suite: failed\n${summary}`);
    if (results.every((r) => !r.ok && isBrowserLaunchFailure(r.tail))) {
      const reason = `Browser suite: the environment is the cause, not a test: every shard failed to launch the browser. No fixer agent was run and nothing is retried.\n${summary}`;
      deps.log?.(reason);
      return { pass: false, summary: reason, environment: true };
    }
    if (attempt === deps.retries) break;
    await deps.runFixer(summary);
  }
  return { pass: false, summary };
}
