// biome-ignore-all lint/complexity/useLiteralKeys: bracket access kept deliberately; separate cleanup
import type {
  ActivitySource,
  RemoteActivity,
  SourceFailure,
  SourceResult,
} from "./intervalsImport.js";

export type IntervalsGet = (request: {
  readonly url: string;
  readonly apiKey: string;
}) => Promise<{
  readonly status: number;
  json(): Promise<unknown>;
  bytes(): Promise<Uint8Array>;
}>;

const API = "https://intervals.icu/api/v1";

const FAILURES: Readonly<Record<SourceFailure, string>> = {
  "rate-limit":
    "intervals.icu is limiting requests. Wait a while and sync again.",
  authentication:
    "intervals.icu did not accept your athlete ID and API key. Check them in your profile.",
  network:
    "Could not reach intervals.icu. Check your connection and try again.",
};

const fail = (
  reason: SourceFailure,
  message = FAILURES[reason],
): SourceResult<never> => ({ ok: false, reason, message });

const noFile: SourceResult<never> = {
  ok: false,
  reason: "no-file",
  message: "No original file",
};

const failureForStatus = (status: number): SourceResult<never> => {
  if (status === 401 || status === 403) return fail("authentication");
  if (status === 429) return fail("rate-limit");
  return fail(
    "network",
    `intervals.icu answered HTTP ${status}. Try again later.`,
  );
};

function indoorOf(r: Record<string, unknown>): { indoor?: boolean } {
  if (r["trainer"] === true || r["type"] === "VirtualRide")
    return { indoor: true };
  if (r["trainer"] === false || typeof r["type"] === "string")
    return { indoor: false };
  return {};
}

function toActivity(raw: unknown): RemoteActivity | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const id =
    typeof r["id"] === "string" || typeof r["id"] === "number"
      ? String(r["id"])
      : undefined;
  const start =
    typeof r["start_date"] === "string"
      ? r["start_date"]
      : r["start_date_local"];
  const startedAt = typeof start === "string" ? Date.parse(start) : NaN;
  if (id === undefined || Number.isNaN(startedAt)) return undefined;
  return {
    id,
    name: typeof r["name"] === "string" ? r["name"] : id,
    startedAt,
    ...indoorOf(r),
  };
}

function newestBound(to: string, now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const localToday = `${now.getFullYear()}-${month}-${day}`;
  const utcToday = now.toISOString().slice(0, 10);
  if (to >= localToday || to >= utcToday) {
    return `${to}T23:59:59`;
  }
  return to;
}

export function intervalsIcuActivitySource(get: IntervalsGet): ActivitySource {
  return {
    async list(range, { athleteId, apiKey }) {
      const newest = newestBound(range.to, new Date());
      const query = `oldest=${encodeURIComponent(range.from)}&newest=${encodeURIComponent(newest)}`;
      try {
        const response = await get({
          url: `${API}/athlete/${encodeURIComponent(athleteId)}/activities?${query}`,
          apiKey,
        });
        if (response.status < 200 || response.status >= 300)
          return failureForStatus(response.status);
        const body = await response.json();
        if (!Array.isArray(body))
          return fail(
            "network",
            "intervals.icu sent an unexpected answer. Try again later.",
          );
        const activities = body
          .map(toActivity)
          .filter((a): a is RemoteActivity => a !== undefined);
        const unreadable = body.length - activities.length;
        return unreadable > 0
          ? { ok: true, value: activities, unreadable }
          : { ok: true, value: activities };
      } catch {
        return fail("network");
      }
    },
    async download(activity, { apiKey }) {
      try {
        const response = await get({
          url: `${API}/activity/${encodeURIComponent(activity.id)}/file`,
          apiKey,
        });
        if (response.status === 404 || response.status === 422) return noFile;
        if (response.status < 200 || response.status >= 300)
          return failureForStatus(response.status);
        return { ok: true, value: await response.bytes() };
      } catch {
        return fail("network");
      }
    },
  };
}
