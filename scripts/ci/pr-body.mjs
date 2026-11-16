import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const ATTRIBUTION =
  "🤖 Generated with [Claude Code](https://claude.com/claude-code)";

function section(body, name) {
  const re = new RegExp(`^#{2,3}\\s*${name}\\s*$`, "im");
  const start = body.search(re);
  if (start < 0) return null;
  const rest = body.slice(start).replace(/^.*\n?/, "");
  const next = rest.search(/^#{1,3}\s/m);
  return (next < 0 ? rest : rest.slice(0, next)).trim();
}

function field(text, name) {
  const m = text.match(
    new RegExp(`^[-*\\s]*\\**${name}:?\\**:?[ \\t]*(.*)$`, "im"),
  );
  return m ? m[1].replace(/\*+/g, "").trim() : null;
}

export function doorOf(body) {
  const danger = section(body ?? "", "Merge Danger");
  if (danger === null) return null;
  const door = field(danger, "Door")?.toLowerCase();
  return door === "one-way" || door === "two-way" ? door : null;
}

export function prBodyProblems(body) {
  const text = body ?? "";
  const problems = [];
  for (const name of ["Summary", "Evidence"]) {
    const s = section(text, name);
    if (s === null) problems.push(`Missing the ${name} section.`);
    else if (!s) problems.push(`The ${name} section is empty.`);
  }
  const danger = section(text, "Merge Danger");
  if (danger === null) {
    problems.push("Missing the Merge Danger section.");
    return problems;
  }
  const door = field(danger, "Door");
  if (!door) problems.push("Merge Danger has no Door.");
  else if (!["one-way", "two-way"].includes(door.toLowerCase()))
    problems.push(`Door must be exactly one-way or two-way, not "${door}".`);
  if (!field(danger, "Blast Radius"))
    problems.push("Merge Danger has no Blast Radius.");
  return problems;
}

const ONE_WAY =
  /^(\.github\/|vercel\.json|\.env|.*migrations?\/|.*schema\.|.*clerk)/i;

export function buildPrBody({ branch, commits, files }) {
  const oneWay = files.filter((f) => ONE_WAY.test(f));
  const door = oneWay.length ? "one-way" : "two-way";
  const blast = oneWay.length
    ? `Touches settings, workflows or data that a revert does not undo: ${oneWay.slice(0, 5).join(", ")}.`
    : `${files.length} changed file(s); a revert undoes it.`;
  return [
    "## Summary",
    "",
    ...commits.map((c) => `- ${c}`),
    "",
    "## Evidence",
    "",
    `Before: \`main\` without the ${branch} commits. After: ${commits.length} commit(s) on \`${branch}\`, with the checks in CI green before merge.`,
    "",
    "## Merge Danger",
    "",
    `- **Door:** ${door}`,
    `- **Blast Radius:** ${blast}`,
    "",
    ATTRIBUTION,
    "",
  ].join("\n");
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function main(argv) {
  if (argv[0] === "--check") {
    const problems = prBodyProblems(process.env.PR_BODY);
    for (const p of problems) console.log(`::error::${p}`);
    if (problems.length) process.exit(1);
    console.log("The pull request body follows the template.");
  } else if (argv[0] === "--build") {
    const base = argv[1] ?? "origin/main";
    const branch = git("branch", "--show-current");
    const commits = git("log", "--reverse", "--format=%s", `${base}..HEAD`)
      .split("\n")
      .filter(Boolean);
    const files = git("diff", "--name-only", `${base}...HEAD`)
      .split("\n")
      .filter(Boolean);
    process.stdout.write(buildPrBody({ branch, commits, files }));
  } else {
    console.error("usage: pr-body.mjs --check | --build [base]");
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  main(process.argv.slice(2));
