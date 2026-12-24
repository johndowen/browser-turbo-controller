const SKIP = [
  "packages/web/src/spotifyPlayer.ts",
  "packages/core/src/saveModule.ts",
];
const SAVE = /["'`](?:PUT|POST|PATCH|DELETE)["'`]/;
const COUNT =
  /\b(?:attempt|attempts|tries|tried|retries|failures)\s*(?:\+\+|\+=\s*1\b)/;
const WAIT = /\b(?:backoff|retryIn|retryAfter|retryDelay)\w*/;

export function saveRetryProblems(files) {
  const out = [];
  for (const [path, src] of files) {
    if (SKIP.some((s) => path.endsWith(s))) continue;
    if (!SAVE.test(src)) continue;
    src.split("\n").forEach((line, i) => {
      if (COUNT.test(line) || WAIT.test(line))
        out.push(
          `${path}:${i + 1} counts tries or waits between tries for a save; send it through saveWithTries in packages/core/src/saveModule.ts.`,
        );
    });
  }
  return out;
}
