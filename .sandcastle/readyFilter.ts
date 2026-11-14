import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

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

export const DEFAULT_FILTER = "assignee:@me";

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

export interface Selection {
  picked: Ticket[];
  skipped: { ticket: Ticket; reason: string }[];
}

export function selectReady(
  tickets: Ticket[],
  terms: Term[],
  me: string,
): Selection {
  const picked: Ticket[] = [];
  const skipped: Selection["skipped"] = [];
  for (const t of tickets) {
    if (t.title.startsWith("Spec:") || t.openBlockers > 0) continue;
    const reasons = terms
      .map((term) => failure(term, t, me))
      .filter((r): r is string => r !== null);
    if (reasons.length === 0) picked.push(t);
    else skipped.push({ ticket: t, reason: reasons.join("; ") });
  }
  return { picked, skipped };
}

export function configuredFilter(): string {
  if (process.env.FACTORY_FILTER !== undefined)
    return process.env.FACTORY_FILTER;
  const file = fileURLToPath(new URL("factory.env", import.meta.url));
  if (existsSync(file)) {
    const line = readFileSync(file, "utf8")
      .split(/\r?\n/)
      .find((l) => l.trim().startsWith("FACTORY_FILTER="));
    if (line)
      return line
        .trim()
        .slice("FACTORY_FILTER=".length)
        .trim()
        .replace(/^(["'])(.*)\1$/, "$2");
  }
  return DEFAULT_FILTER;
}

export function filterProblem(filter: string): string | null {
  const parsed = parseFilter(filter);
  return "error" in parsed
    ? `Invalid FACTORY_FILTER "${filter}". ${parsed.error} Set it in .sandcastle/factory.env or the environment, as GitHub search terms (see scripts/factory/README.md).`
    : null;
}
