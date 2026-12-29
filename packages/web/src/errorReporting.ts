import * as Sentry from "@sentry/browser";
import type { ConnectRefusal } from "@turbo/core";

const URL_PATTERN = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)]+/gi;
const BEARER_PATTERN = /\bBearer\s+\S+/gi;
const SECRET_PAIR_PATTERN =
  /\b(token|code|secret|key|password|authorization|access_token|refresh_token)(["']?\s*[=:]\s*["']?)[^\s"'&,;}]+/gi;
const TOKEN_PATTERN = /[A-Za-z0-9_\-.~+/=]{24,}/g;
const EMAIL_PATTERN = /[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g;
const MAC_PATTERN = /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi;

export function urlToPath(url: string): string {
  try {
    return new URL(url, "http://local.invalid").pathname;
  } catch {
    return url.split(/[?#]/)[0] ?? "";
  }
}

const ROUTE_PATTERN = /\{[^{}]*"type":\s*"outdoor-route"[^{}]*\}/g;

export function scrubText(text: string): string {
  return text
    .replace(ROUTE_PATTERN, "[redacted]")
    .replace(URL_PATTERN, (u) => urlToPath(u))
    .replace(EMAIL_PATTERN, "[redacted]")
    .replace(BEARER_PATTERN, "[redacted]")
    .replace(SECRET_PAIR_PATTERN, "$1$2[redacted]")
    .replace(MAC_PATTERN, "[redacted]")
    .replace(TOKEN_PATTERN, (m) => (m.startsWith("/") ? m : "[redacted]"));
}

export const NO_IP = "0.0.0.0";

const KEPT_FIELDS = [
  "event_id",
  "timestamp",
  "platform",
  "level",
  "release",
  "environment",
];

export function scrubEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  const frame = (f: Sentry.StackFrame): Sentry.StackFrame => {
    const kept: Sentry.StackFrame = {};
    if (f.function) kept.function = f.function;
    if (f.lineno !== undefined) kept.lineno = f.lineno;
    if (f.colno !== undefined) kept.colno = f.colno;
    if (f.filename) kept.filename = urlToPath(f.filename);
    return kept;
  };
  const out: Sentry.ErrorEvent = {
    type: undefined,
    user: { ip_address: NO_IP },
  };
  for (const field of KEPT_FIELDS) {
    if (field in event)
      Object.assign(out, { [field]: Reflect.get(event, field) });
  }
  if (event.message) out.message = scrubText(event.message);
  if (event.exception?.values) {
    out.exception = {
      values: event.exception.values.map((v) => {
        const kept: Sentry.Exception = {};
        if (v.type) kept.type = v.type;
        if (v.value) kept.value = scrubText(v.value);
        if (v.stacktrace?.frames) {
          kept.stacktrace = { frames: v.stacktrace.frames.map(frame) };
        }
        return kept;
      }),
    };
  }
  if (event.request?.url) out.request = { url: urlToPath(event.request.url) };
  return out;
}

const NOISE = [
  /ResizeObserver loop/i,
  /Non-Error promise rejection captured/i,
  /^Script error\.?$/i,
];
const DENY_URLS = [
  /^chrome-extension:/i,
  /^moz-extension:/i,
  /^safari-(web-)?extension:/i,
];

let active = false;

export const MAX_REPORTS_PER_SESSION = 10;
let sent = 0;
const seen = new Set<string>();

export function resetReportCount(): void {
  sent = 0;
  seen.clear();
}

function eventKey(event: Sentry.ErrorEvent): string {
  const first = event.exception?.values?.[0];
  return first
    ? `${first.type ?? ""}: ${first.value ?? ""}`
    : `msg: ${event.message ?? ""}`;
}

function allowSend(event: Sentry.ErrorEvent): boolean {
  if (!crashReportsEnabled() || sent >= MAX_REPORTS_PER_SESSION) return false;
  const key = eventKey(event);
  if (seen.has(key)) return false;
  seen.add(key);
  sent += 1;
  return true;
}

const CRASH_REPORTS_KEY = "turbo.crashReports";

export function crashReportsEnabled(): boolean {
  try {
    return localStorage.getItem(CRASH_REPORTS_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setCrashReportsEnabled(on: boolean): void {
  try {
    if (on) localStorage.removeItem(CRASH_REPORTS_KEY);
    else localStorage.setItem(CRASH_REPORTS_KEY, "off");
  } catch {}
}

export function initErrorReporting(opts: {
  dsn: string | undefined;
  release: string;
}): void {
  if (!opts.dsn) return;
  try {
    Sentry.init({
      dsn: opts.dsn,
      release: opts.release,
      defaultIntegrations: false,
      integrations: [
        Sentry.globalHandlersIntegration({
          onerror: true,
          onunhandledrejection: true,
        }),
        Sentry.dedupeIntegration(),
        Sentry.eventFiltersIntegration(),
      ],
      sampleRate: 1,
      tracesSampleRate: 0,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      maxBreadcrumbs: 0,
      ignoreErrors: NOISE,
      denyUrls: DENY_URLS,
      beforeSend: (event) => (allowSend(event) ? scrubEvent(event) : null),
      beforeBreadcrumb: () => null,
    });
    active = true;
  } catch {
    active = false;
  }
}

export function reportCrash(error: unknown): void {
  if (!active || !crashReportsEnabled()) return;
  try {
    Sentry.captureException(error);
  } catch {}
}

export function reportSpotifyRefusal(d: ConnectRefusal): void {
  reportCrash(
    new Error(
      `Spotify refused connect: status=${d.status ?? "none"} product=${
        d.productPresent ? (d.product ?? "") : "absent"
      }`,
    ),
  );
}
