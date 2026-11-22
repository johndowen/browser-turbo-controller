export type SecretScanResult = { ok: boolean; tail: string };

export type SecretScanDeps = {
  scan: () => Promise<SecretScanResult> | SecretScanResult;
  runFixer: (notes: string) => Promise<void>;
  retries: number;
  log?: (line: string) => void;
};

export async function runSecretScan(
  deps: SecretScanDeps,
): Promise<{ pass: boolean; summary: string }> {
  let summary = "";
  for (let attempt = 0; attempt <= deps.retries; attempt++) {
    const result = await deps.scan();
    if (result.ok) {
      deps.log?.("Secret scan: no findings");
      return { pass: true, summary: "" };
    }
    summary = result.tail;
    deps.log?.(`Secret scan: findings\n${summary}`);
    if (attempt === deps.retries) break;
    await deps.runFixer(summary);
  }
  return { pass: false, summary };
}
