export type LiveRequest = {
  method: string;
  url: string;
  status: number | null;
  ms: number | null;
  failure: string | null;
};

export type LiveSeen = {
  url: string;
  headings: string[];
  texts: string[];
  requests: LiveRequest[];
  pageErrors: string[];
};

const clean = (items: string[]): string =>
  items
    .map((item) => item.trim())
    .filter((item) => item !== "")
    .join(" | ") || "none";

function requestLine(request: LiveRequest, origin: string): string | null {
  const url = new URL(request.url);
  if (url.origin !== origin || !url.pathname.startsWith("/api/")) return null;
  const head = `${request.method} ${url.pathname}`;
  if (request.status !== null) {
    return request.ms === null
      ? `${head} ${request.status}`
      : `${head} ${request.status} ${Math.round(request.ms)}ms`;
  }
  if (request.failure !== null) return `${head} failed ${request.failure}`;
  return `${head} no answer`;
}

export function liveReport(seen: LiveSeen, hide: string[]): string {
  const page = new URL(seen.url);
  const requests = seen.requests
    .map((request) => requestLine(request, page.origin))
    .filter((line): line is string => line !== null);
  const errors = seen.pageErrors.map((error) => error.split("\n")[0] ?? "");
  let text = [
    "Live check saw:",
    `Screen: ${page.pathname}`,
    `Headings: ${clean(seen.headings)}`,
    `Text: ${clean(seen.texts)}`,
    "Requests:",
    ...(requests.length > 0 ? requests : ["none"]),
    "Page errors:",
    ...(errors.length > 0 ? errors : ["none"]),
  ].join("\n");
  for (const value of hide) {
    if (value !== "") text = text.split(value).join("[hidden]");
  }
  text = text.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]");
  return text.length > 1000 ? `${text.slice(0, 999)}…` : text;
}
