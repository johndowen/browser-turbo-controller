import { execFileSync } from "node:child_process";
import { previewLabel } from "../scripts/factory/verdict.mjs";
import { startable } from "./grouping.ts";
import {
  configuredFilter,
  filterProblem,
  mergedTicketNumbers,
  parseFilter,
  selectReady,
  type Ticket,
} from "./readyFilter.ts";

const gh = (...args: string[]) =>
  execFileSync("gh", args, { encoding: "utf8" });

const status = process.argv.includes("--status");
const filterText = configuredFilter();
const parsed = parseFilter(filterText);
if ("error" in parsed) {
  console.error(`preflight: ${filterProblem(filterText)}`);
  process.exit(1);
}
const repo = gh(
  "repo",
  "view",
  "--json",
  "nameWithOwner",
  "--jq",
  ".nameWithOwner",
).trim();
const me = gh("api", "user", "--jq", ".login").trim();
const raw = JSON.parse(
  gh(
    "issue",
    "list",
    "-R",
    repo,
    "--label",
    "ready-for-agent",
    "--state",
    "open",
    "--limit",
    "200",
    "--json",
    "number,title,body,comments,assignees,labels",
  ),
) as {
  number: number;
  title: string;
  body: string;
  comments: { body: string }[];
  assignees: { login: string }[];
  labels: { name: string }[];
}[];
const extra = new Map(raw.map((r) => [r.number, r]));
const tickets: Ticket[] = raw.map((r) => ({
  number: r.number,
  title: r.title,
  assignees: r.assignees.map((a) => a.login),
  labels: r.labels.map((l) => l.name),
  openBlockers: r.title.startsWith("Spec:")
    ? 0
    : Number(
        gh(
          "api",
          `repos/${repo}/issues/${r.number}/dependencies/blocked_by`,
          "--jq",
          '[.[] | select(.state == "open")] | length',
        ).trim(),
      ),
}));
const merged = mergedTicketNumbers(
  execFileSync("git", ["log", "--format=%s", "HEAD"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).split("\n"),
);
const branch = execFileSync("git", ["branch", "--show-current"], {
  encoding: "utf8",
}).trim();
const selection = selectReady(tickets, parsed.terms, me, merged);
const { start: picked, held } = startable(selection.picked, branch);
const skipped = selection.skipped;

if (status) {
  console.log(`filter: ${filterText}  (you are ${me})`);
  console.log(previewLabel);
  for (const t of picked) console.log(`  #${t.number} ${t.title}`);
  console.log(`branch: ${branch}`);
  console.log(`ready for you but not grouped to this branch: ${held.length}`);
  for (const h of held)
    console.log(`  #${h.ticket.number} ${h.ticket.title} (${h.reason})`);
  console.log(`ready but outside the filter: ${skipped.length}`);
  for (const s of skipped)
    console.log(`  #${s.ticket.number} ${s.ticket.title} (${s.reason})`);
} else {
  console.log(
    JSON.stringify(
      picked.map((t) => {
        const r = extra.get(t.number);
        return {
          number: t.number,
          title: t.title,
          body: r?.body,
          comments: r?.comments.map((c) => c.body),
        };
      }),
    ),
  );
}
