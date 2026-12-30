import { createHash } from "node:crypto";

const TITLES_FROM = "2026-12-29";
const FILE = "packages/web/src/whatsNew.ts";

export function riderSourceHash(files) {
  const sorted = [...files].sort(([a], [b]) => {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  });
  const h = createHash("sha256");
  for (const [path, text] of sorted) h.update(`${path}\n${text}\n`);
  return h.digest("hex");
}

export function riderFiles(ctx) {
  return ctx
    .list("packages/web/src")
    .filter(
      (p) =>
        (p.endsWith(".tsx") || p.endsWith(".css")) && !p.includes(".test."),
    )
    .map((p) => [p, ctx.read(p)]);
}

const textProblem = (text) => {
  if (!text.endsWith(".")) return "does not end with a full stop";
  if (/#\d/.test(text)) return "contains a ticket number";
  if (text.includes("`")) return "contains a backtick";
  if (/pull request/i.test(text) || /\bPR\b/.test(text))
    return "mentions a pull request";
  if (/\b(API|MCP|OAuth|JSON|URL|SQL)\b/i.test(text))
    return "contains a technical word";
  if (/\w\.(ts|tsx|css|mjs|json)\b/.test(text)) return "names a file";
  if (text.length > 160) return "is longer than 160 characters";
  return "";
};

export function whatsNewProblems(source, hash) {
  const out = [];
  const m = /RIDER_SOURCE\s*=\s*"([0-9a-f]{64})"/.exec(source);
  if (!m) out.push(`${FILE}: RIDER_SOURCE is missing; set it to "${hash}"`);
  else if (m[1] !== hash)
    out.push(
      `${FILE}: what a Rider sees has changed. Add one plain sentence about it at the top of WHATS_NEW, or, if a Rider will notice nothing, leave WHATS_NEW as it is; either way set RIDER_SOURCE to "${hash}".`,
    );
  for (const t of source.matchAll(/text:\s*"([^"]*)"/g)) {
    const why = textProblem(t[1]);
    if (why) out.push(`${FILE}: "${t[1]}" ${why}`);
  }
  for (const [line] of source.matchAll(/\{[^{}]*\}/g)) {
    const id = /\bid:\s*"([^"]*)"/.exec(line);
    const date = /\bdate:\s*"(\d{4}-\d{2}-\d{2})"/.exec(line);
    if (!id || !date || date[1] < TITLES_FROM) continue;
    const title = /\btitle:\s*"([^"]*)"/.exec(line);
    if (!title) out.push(`${FILE}: "${id[1]}" has no title`);
    else if (title[1].length > 40)
      out.push(`${FILE}: title "${title[1]}" is longer than 40 characters`);
  }
  return out;
}
