export function ownerNotifyProblems(path, src) {
  const problems = [];
  if (path === "scripts/factory/ship.mjs") {
    const lines = src.split("\n");
    const start = lines.findIndex((l) => /^\s*const notify = /.test(l));
    if (start < 0) {
      problems.push(`${path}: defines no notify function.`);
    } else if (!/notify\.ts/.test(lines.slice(start, start + 6).join("\n"))) {
      problems.push(
        `${path}: notify must call .sandcastle/notify.ts, the one notification function.`,
      );
    }
    lines.forEach((line, index) => {
      if (
        start >= 0 &&
        index > start + 6 &&
        /\bok: false\b/.test(line) &&
        !/\bnotify\(/.test(lines.slice(index - 6, index + 1).join("\n"))
      ) {
        problems.push(
          `${path}:${index + 1}: a stop path exits without notify; the owner must be told.`,
        );
      }
    });
  } else if (
    path === ".sandcastle/supervise.ts" ||
    path === ".sandcastle/main.ts"
  ) {
    if (!/\bnotifyOwner\b/.test(src)) {
      problems.push(`${path}: a stop path here must send notifyOwner.`);
    }
  } else if (path === ".sandcastle/usageLimit.ts") {
    if (!/\bnotifyOwner\b/.test(src)) {
      problems.push(
        `${path}: stopping for the usage limit must send notifyOwner.`,
      );
    }
  }
  return problems;
}
