const FIELDS = "ftp|wPrime|riderWeight|thresholdHeartRate|startingForm";
const DIRECT = new RegExp(
  `\\b(?:library|lib|storedLibrary)\\??\\.(?:${FIELDS})\\b|\\{[^}]*\\b(?:${FIELDS})\\b[^}]*\\}\\s*=\\s*(?:library|lib)\\b`,
);

export function riderSettingsProblems(files) {
  const problems = [];
  for (const [path, source] of files) {
    if (!/packages\/web\/src\/.*\.tsx?$/.test(path)) continue;
    if (/\.test\.tsx?$/.test(path) || path.endsWith("/accountSettings.ts"))
      continue;
    source.split("\n").forEach((line, i) => {
      if (DIRECT.test(line))
        problems.push(
          `${path}:${i + 1} reads a Rider setting straight from a Library; use riderSettings or useRiderSettings from accountSettings.ts.`,
        );
    });
  }
  return problems;
}
