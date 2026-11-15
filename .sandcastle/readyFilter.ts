import { factorySetting } from "./factorySetting.ts";

export interface Ticket {
  number: number;
  title: string;
  assignees: string[];
  labels: string[];
  openBlockers: number;
}

export type Term =
  | { kind: "assignee"; login: string; negate: boolean }
  | { kind: "label"; name: string; negate: boolean }
  | { kind: "no"; field: "assignee" | "label" }
  | { kind: "has"; field: "assignee" | "label" };

export const DEFAULT_FILTER = "assignee:@me -label:security";

export function parseFilter(
  text: string,
): { terms: Term[] } | { error: string } {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return { error: "The filter is empty." };
  const terms: Term[] = [];
  for (const word of words) {
    const negate = word.startsWith("-");
    const body = negate ? word.slice(1) : word;
    const at = body.indexOf(":");
    const key = at < 0 ? "" : body.slice(0, at);
    const value = at < 0 ? "" : body.slice(at + 1).replace(/^"(.*)"$/, "$1");
    if (!value) return { error: `"${word}" is not a search term (key:value).` };
    if (key === "assignee")
      terms.push({ kind: "assignee", login: value, negate });
    else if (key === "label")
      terms.push({ kind: "label", name: value, negate });
    else if ((key === "no" || key === "has") && !negate) {
      if (value !== "assignee" && value !== "label")
        return {
          error: `"${word}" is not supported. Use ${key}:assignee or ${key}:label.`,
        };
      terms.push({ kind: key, field: value });
    } else {
      return {
        error: `"${word}" is not supported. Use assignee:, label:, no:assignee, no:label or has:.`,
      };
    }
  }
  return { terms };
}

const lower = (list: string[]) => list.map((s) => s.toLowerCase());

function failure(term: Term, t: Ticket, me: string): string | null {
  const assignees = lower(t.assignees);
  const labels = lower(t.labels);
  switch (term.kind) {
    case "assignee": {
      const login = (term.login === "@me" ? me : term.login).toLowerCase();
      const has = assignees.includes(login);
      if (term.negate) return has ? `assigned to ${login}` : null;
      if (has) return null;
      return t.assignees.length === 0
        ? "no assignee"
        : `assigned to ${t.assignees.join(", ")}`;
    }
    case "label": {
      const has = labels.includes(term.name.toLowerCase());
      if (term.negate) return has ? `labelled ${term.name}` : null;
      return has ? null : `not labelled ${term.name}`;
    }
    case "no":
      if (term.field === "assignee")
        return t.assignees.length === 0
          ? null
          : `assigned to ${t.assignees.join(", ")}`;
      return t.labels.length === 0 ? null : "has labels";
    case "has":
      if (term.field === "assignee")
        return t.assignees.length > 0 ? null : "no assignee";
      return t.labels.length > 0 ? null : "no labels";
  }
}

export function mergedTicketNumbers(subjects: string[]): Set<number> {
  const merged = new Set<number>();
  for (const subject of subjects) {
    const ralph = /^RALPH:.*?\(#(\d+)[,)]/.exec(subject);
    if (ralph?.[1]) merged.add(Number(ralph[1]));
    const branch = /sandcastle\/issue-(\d+)\b/.exec(subject);
    if (branch?.[1] && subject.startsWith("Merge"))
      merged.add(Number(branch[1]));
  }
  return merged;
}

export interface Selection {
  picked: Ticket[];
  skipped: { ticket: Ticket; reason: string }[];
}

export function selectReady(
  tickets: Ticket[],
  terms: Term[],
  me: string,
  merged: ReadonlySet<number> = new Set(),
): Selection {
  const picked: Ticket[] = [];
  const skipped: Selection["skipped"] = [];
  for (const t of tickets) {
    if (t.title.startsWith("Spec:") || t.openBlockers > 0) continue;
    if (merged.has(t.number)) {
      skipped.push({
        ticket: t,
        reason: "work already merged into this branch",
      });
      continue;
    }
    const reasons = terms
      .map((term) => failure(term, t, me))
      .filter((r): r is string => r !== null);
    if (reasons.length === 0) picked.push(t);
    else skipped.push({ ticket: t, reason: reasons.join("; ") });
  }
  return { picked, skipped };
}

export function configuredFilter(): string {
  return factorySetting("FACTORY_FILTER") ?? DEFAULT_FILTER;
}

export function laneProblem(branch: string, filter: string): string | null {
  const parsed = parseFilter(filter);
  if ("error" in parsed) return null;
  const labelled = (negate: boolean) =>
    parsed.terms.some(
      (t) =>
        t.kind === "label" &&
        t.name.toLowerCase() === "security" &&
        t.negate === negate,
    );
  if (branch.startsWith("feature/") && !labelled(true)) {
    return `The filter "${filter}" could match security tickets, but this is a feature branch. Add -label:security to FACTORY_FILTER (ADR 0016).`;
  }
  if (branch.startsWith("security/") && !labelled(false)) {
    return `The filter "${filter}" could match tickets that are not security tickets, but this is a security branch. Set FACTORY_FILTER=assignee:@me label:security (ADR 0016).`;
  }
  return null;
}

export function filterProblem(filter: string): string | null {
  const parsed = parseFilter(filter);
  return "error" in parsed
    ? `Invalid FACTORY_FILTER "${filter}". ${parsed.error} Set it in .sandcastle/factory.env or the environment, as GitHub search terms (see scripts/factory/README.md).`
    : null;
}
