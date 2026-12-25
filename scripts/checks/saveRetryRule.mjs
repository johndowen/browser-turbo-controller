const SKIP = [
  "packages/web/src/spotifyPlayer.ts",
  "packages/core/src/saveModule.ts",
];
const NAMES = /\b(?:saveWithTries|triesLeft|MAX_TRIES|backoffMs)\b/;

export function saveRetryProblems(files) {
  const out = [];
  for (const [path, src] of files) {
    if (SKIP.some((s) => path.endsWith(s))) continue;
    src.split("\n").forEach((line, i) => {
      if (NAMES.test(line))
        out.push(
          `${path}:${i + 1} save-retry-rule: a save is sent once; it is not retried or waited on between tries.`,
        );
    });
  }
  return out;
}
