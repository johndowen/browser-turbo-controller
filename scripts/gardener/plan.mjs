import { deadCodeGroupBody } from "../dead-code/findings.mjs";

export const humanLimit = 8;

const checkPrefix = "Repo check: ";

export function checkViolations(output) {
  return [
    ...new Set(
      output
        .split("\n")
        .filter((line) => line.startsWith("check: "))
        .map((line) => line.slice("check: ".length).trim())
        .filter(Boolean),
    ),
  ].map((message) => ({
    title: `${checkPrefix}${message}`.slice(0, 200),
    body: [
      "## What to build",
      "",
      `The scheduled gardener run ran \`pnpm check:repo\` and it reported:`,
      "",
      `> ${message}`,
      "",
      "Bring the repo back to a state where this check passes, without weakening the check.",
      "",
      "## Acceptance criteria",
      "",
      "- [ ] `pnpm check:repo` no longer reports this violation.",
      "- [ ] `pnpm check` passes.",
      "",
      "## Blocked by",
      "",
      "None (can start immediately)",
    ].join("\n"),
    labels: ["ready-for-agent", "gardener"],
    needsHuman: false,
  }));
}

export const deadCodeGroupTitle =
  "Dead code: findings the pull request check could not catch";

export function deadCodeViolations(findings) {
  if (findings.length === 0) return [];
  return [
    {
      title: deadCodeGroupTitle,
      body: deadCodeGroupBody(findings),
      labels: ["ready-for-agent", "gardener", "dead-code"],
      needsHuman: false,
    },
  ];
}

export function planTickets(violations, openTitles, humanOpen) {
  const open = new Set(openTitles);
  const create = [];
  const held = [];
  let humans = humanOpen;
  for (const violation of violations) {
    if (open.has(violation.title)) continue;
    open.add(violation.title);
    if (violation.needsHuman) {
      if (humans >= humanLimit) {
        held.push(violation);
        continue;
      }
      humans += 1;
      create.push({
        ...violation,
        labels: ["ready-for-human", "P3", "gardener"],
      });
      continue;
    }
    create.push(violation);
  }
  return { create, held };
}

export function summary(violations, plan) {
  if (violations.length === 0) return "No violations found; nothing opened.";
  const skipped = violations.length - plan.create.length - plan.held.length;
  const parts = [
    `${violations.length} violation(s)`,
    `${plan.create.length} new ticket(s)`,
    `${skipped} already open`,
  ];
  if (plan.held.length > 0) {
    parts.push(
      `${plan.held.length} held back: ${humanLimit} ready-for-human tickets are open`,
    );
  }
  return parts.join(", ");
}
