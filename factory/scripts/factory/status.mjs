import { readFileSync } from "node:fs";
import { factoryFile } from "../packageRoot.mjs";
import {
  factoryLogFile,
  newestProgressAgeSeconds,
  readFactoryLog,
} from "./factorylog.mjs";
import {
  cloneDir,
  currentBranch,
  git,
  latestLog,
  loopPids,
  pnpmRun,
  sandboxContainers,
  sandboxKind,
  sh,
  tsxRun,
} from "./lib.mjs";
import { reportLines, runReport } from "./report.mjs";
import { factoryVerdict } from "./verdict.mjs";

const trim = (text) =>
  text
    .split("\n")
    .filter((l) => !/^\s+at /.test(l))
    .map((l) => l.slice(0, 200));

export async function status({ out }) {
  const root = cloneDir();
  const branch = currentBranch(root);
  const log = latestLog(branch);
  const text = log ? readFileSync(log, "utf8") : "";
  const running = loopPids(root).length > 0;
  const pr = sh("gh", [
    "pr",
    "list",
    "--head",
    branch,
    "--state",
    "all",
    "--json",
    "url",
    "--jq",
    ".[0].url // empty",
  ]).stdout;
  const verdict = factoryVerdict({
    log: text,
    running,
    pullRequestUrl: pr || undefined,
  });
  const report = runReport(text);
  const note = tsxRun(root, factoryFile(".sandcastle/notify.ts"), ["--last"]);
  if (note.ok && note.stdout) out(note.stdout);
  out(verdict);
  const age = newestProgressAgeSeconds(readFactoryLog(factoryLogFile()));
  out(
    age === undefined
      ? "newest progress line: none yet"
      : `newest progress line: ${age}s ago`,
  );
  for (const line of reportLines(report)) out(line);
  git(root, "fetch", "-q", "origin");
  const kind = sandboxKind(root);
  const dirty = git(root, "status", "--porcelain")
    .stdout.split("\n")
    .filter(Boolean).length;
  out(`branch: ${branch}   uncommitted files: ${dirty}   sandbox: ${kind}`);
  for (const script of [
    [factoryFile(".sandcastle/branchPullRequest.ts"), []],
    [factoryFile(".sandcastle/prWatch.ts"), ["--status"]],
  ]) {
    const r = tsxRun(root, script[0], script[1]);
    if (r.stdout) out(r.stdout);
  }
  const ahead = git(root, "rev-list", "--count", "origin/main..HEAD");
  const behind = git(root, "rev-list", "--count", "HEAD..origin/main");
  if (ahead.ok && behind.ok) {
    out(`against origin/main: ahead ${ahead.stdout}, behind ${behind.stdout}`);
  }
  const queue = humanQueue(root);
  if (queue) out(queue);
  const port = tsxRun(root, factoryFile(".sandcastle/portEnv.ts"), []);
  if (port.stdout) out(port.stdout);
  const costs = tsxRun(root, factoryFile(".sandcastle/agentRuns.ts"), []);
  if (costs.stdout) out(costs.stdout);
  out(running ? "loop: RUNNING" : "loop: not running");
  for (const script of [
    [factoryFile(".sandcastle/supervise.ts"), ["--status"]],
    [factoryFile(".sandcastle/concurrency.ts"), ["--status"]],
  ]) {
    const r = tsxRun(root, script[0], script[1]);
    if (r.stdout) out(r.stdout);
  }
  if (kind === "docker") {
    const mine = sandboxContainers(root);
    out(
      `containers:\n${mine.map((c) => `  ${c.name}  ${c.status}`).join("\n")}`,
    );
  }
  if (log) {
    out(`latest log: ${log}`);
    for (const line of trim(text).filter(Boolean).slice(-12)) out(line);
    const verdicts = text.split("\n").filter((l) => l.startsWith("verdict #"));
    out("verdicts:");
    for (const line of verdicts.slice(-10)) out(line.slice(0, 200));
  }
  const ready = tsxRun(root, factoryFile(".sandcastle/ready-issues.ts"), [
    "--status",
  ]);
  out(ready.ok ? ready.stdout : "(could not list tickets; see the line above)");
  return {
    ok: true,
    data: { branch, running, verdict, log, progressAgeSeconds: age, ...report },
  };
}

function humanQueue(root) {
  const listed = sh("gh", [
    "issue",
    "list",
    "--label",
    "ready-for-human",
    "--assignee",
    "@me",
    "--state",
    "open",
    "--limit",
    "200",
    "--json",
    "number",
    "--jq",
    "length",
  ]);
  const limit = pnpmRun(root, [
    "--silent",
    "exec",
    "node",
    "--input-type=module",
    "-e",
    'import { humanLimit } from "./scripts/gardener/plan.mjs"; console.log(humanLimit)',
  ]);
  if (!listed.ok || !limit.ok) return undefined;
  const over =
    Number(listed.stdout) > Number(limit.stdout) ? " (OVER the limit)" : "";
  return `your human queue: ${listed.stdout} of ${limit.stdout}${over}`;
}
