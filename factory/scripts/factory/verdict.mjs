const usageLine = /\[usage\] (planner|merger|(?:implementer|reviewer) #(\d+))/g;
const stackLine = /^\s+at /;
const errorLine = /^(preflight:|error|.*\b(Error|failed|fatal)\b)/i;

export function logSlug(branch) {
  return branch.replace(/[^A-Za-z0-9._-]+/g, "-");
}

export const previewLabel = "next launch would pick up:";

export function logsOfBranch(branch, files) {
  const pattern = new RegExp(
    `(^|/)sandcastle-run-${logSlug(branch).replace(/[.]/g, "\\.")}-\\d{8}-\\d{6}\\.log$`,
  );
  return files
    .filter((f) => pattern.test(f))
    .sort()
    .reverse();
}

export function loopRunningIn(checkout, loops) {
  return loops.some((loop) => loop.cwd === checkout);
}

function currentWork(text) {
  const seen = [...text.matchAll(usageLine)];
  const last = seen.at(-1);
  if (!last) return { agent: "planner", tickets: [] };
  const [, label, ticket] = last;
  if (label === "merger") return { agent: "planner", tickets: [] };
  if (label === "planner") {
    const plan = text.lastIndexOf("Planning complete.");
    const tickets = [];
    if (plan >= 0) {
      for (const m of text.slice(plan).matchAll(/^ {2}#?(\d+): .* → /gm))
        tickets.push(m[1]);
    }
    return { agent: "implementer", tickets };
  }
  if (label.startsWith("implementer"))
    return { agent: "reviewer", tickets: [ticket] };
  return { agent: "merger", tickets: [ticket] };
}

function errorText(lines) {
  const real = lines.filter((l) => l.trim() && !stackLine.test(l));
  const hit = [...real].reverse().find((l) => errorLine.test(l));
  return (hit ?? real.at(-1) ?? "the loop ended without writing a log").trim();
}

export function factoryVerdict({ log, running, pullRequestUrl }) {
  const text = log ?? "";
  if (running) {
    const { agent, tickets } = currentWork(text);
    const on = tickets.length
      ? ` on ${tickets.map((t) => `#${t}`).join(", ")}`
      : "";
    return `WORKING: ${agent}${on}`;
  }
  const finished =
    /^All done\./m.test(text) || /^No unblocked issues to work on/m.test(text);
  const failed = /^preflight:/m.test(text) || !finished;
  if (!failed) {
    if (pullRequestUrl) return `DONE: ${pullRequestUrl}`;
    const ship = text.match(/^Ship: (.*)$/m)?.[1];
    return ship ? `DONE: ${ship}` : "DONE: ready to ship";
  }
  const line = errorText(text.split("\n")).slice(0, 200);
  return `STOPPED: ${line}`;
}

if (process.argv[1]?.endsWith("verdict.mjs")) {
  const { readFileSync } = await import("node:fs");
  const [logPath, running, pullRequestUrl] = process.argv.slice(2);
  let log = "";
  try {
    log = logPath ? readFileSync(logPath, "utf8") : "";
  } catch {}
  console.log(
    factoryVerdict({
      log,
      running: running === "running",
      pullRequestUrl: pullRequestUrl || undefined,
    }),
  );
}
