import type { Ticket } from "./readyFilter.ts";

const GROUP_PREFIX = "branch:";

export function groupLabel(branch: string): string {
  return `${GROUP_PREFIX}${branch}`;
}

export function groupsOf(labels: string[]): string[] {
  return labels
    .filter((l) => l.toLowerCase().startsWith(GROUP_PREFIX))
    .map((l) => l.slice(GROUP_PREFIX.length));
}

export function isGroupableBranch(branch: string): boolean {
  return /^(feature|security)\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch);
}

export function groupingRefusal(branch: string): string | null {
  return isGroupableBranch(branch)
    ? null
    : `"${branch}" is not a feature branch off main. Group tickets only to feature/<name> or security/<name>.`;
}

function ownGroup(
  t: Ticket,
  branch: string,
): "here" | "elsewhere" | "ungrouped" | "split" {
  const groups = groupsOf(t.labels);
  if (groups.length === 0) return "ungrouped";
  if (groups.length > 1) return "split";
  return groups[0] === branch ? "here" : "elsewhere";
}

function groupReason(t: Ticket, branch: string): string | null {
  switch (ownGroup(t, branch)) {
    case "here":
      return null;
    case "ungrouped":
      return `not grouped to a branch (add label ${groupLabel(branch)})`;
    case "split":
      return `grouped to more than one branch: ${groupsOf(t.labels).join(", ")}`;
    case "elsewhere":
      return `grouped to ${groupsOf(t.labels).join(", ")}`;
  }
}

export function startable(
  picked: Ticket[],
  branch: string,
): { start: Ticket[]; held: { ticket: Ticket; reason: string }[] } {
  const start: Ticket[] = [];
  const held: { ticket: Ticket; reason: string }[] = [];
  for (const ticket of picked) {
    const reason = groupReason(ticket, branch);
    if (reason === null) start.push(ticket);
    else held.push({ ticket, reason });
  }
  return { start, held };
}

export function groupingProblems(
  branch: string,
  tickets: Ticket[],
  me: string,
): string[] {
  if (!isGroupableBranch(branch)) return [];
  const mine = tickets.filter(
    (t) =>
      !t.title.startsWith("Spec:") &&
      t.assignees.some((a) => a.toLowerCase() === me.toLowerCase()) &&
      groupsOf(t.labels).includes(branch),
  );
  const problems: string[] = [];
  if (mine.length === 0) {
    problems.push(
      `No ready-for-agent ticket assigned to you is grouped to ${branch}. Group tickets with scripts/factory/group.sh ${branch} <ticket numbers>.`,
    );
  }
  for (const t of mine) {
    const groups = groupsOf(t.labels);
    if (groups.length > 1) {
      problems.push(
        `#${t.number} ${t.title} is grouped to more than one branch (${groups.join(", ")}). A ticket belongs to at most one branch.`,
      );
    }
  }
  return problems;
}
