export const SHARDS = 4;

export type ShardResult = { shard: number; ok: boolean; tail: string };

export type BrowserSuiteDeps = {
  runShards: (total: number) => Promise<ShardResult[]>;
  runFixer: (notes: string) => Promise<void>;
  retries: number;
  log?: (line: string) => void;
};

export function failureSummary(results: ShardResult[]): string {
  return results
    .filter((r) => !r.ok)
    .map((r) => `Shard ${r.shard} of ${results.length} failed:\n${r.tail}`)
    .join("\n\n");
}

export async function runBrowserSuite(
  deps: BrowserSuiteDeps,
): Promise<{ pass: boolean; summary: string }> {
  let summary = "";
  for (let attempt = 0; attempt <= deps.retries; attempt++) {
    const results = await deps.runShards(SHARDS);
    summary = failureSummary(results);
    if (results.every((r) => r.ok)) {
      deps.log?.(`Browser suite: all ${SHARDS} shards passed`);
      return { pass: true, summary: "" };
    }
    deps.log?.(`Browser suite: failed\n${summary}`);
    if (attempt === deps.retries) break;
    await deps.runFixer(summary);
  }
  return { pass: false, summary };
}
