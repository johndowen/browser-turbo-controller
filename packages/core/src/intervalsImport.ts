/**
 * Import of Outdoor Rides from intervals.icu. The service sits behind
 * `ActivitySource` so tests use a fake; the real client is a thin adapter at the
 * edge. Each downloaded original file goes through `importFitFiles`, so Import is
 * add-only: an existing Ride is never changed or deleted.
 */
import { listRides } from "./analysis.js";
import { type FitnessInput, localDay } from "./fitness.js";
import type { Thresholds } from "./outdoorLoad.js";
import { importFitFiles, startsSameRide } from "./outdoorStore.js";
import type { RideFileStore } from "./ridefile.js";
import type { IntervalsCredentials } from "./upload.js";

/** One activity in the Rider's intervals.icu history. */
export interface RemoteActivity {
  readonly id: string;
  readonly name: string;
  /** Start time, epoch milliseconds. */
  readonly startedAt: number;
}

export interface DateRange {
  /** Inclusive start and end, as YYYY-MM-DD dates. */
  readonly from: string;
  readonly to: string;
}

export type SourceFailure = "rate-limit" | "authentication" | "network";
export type SourceResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly reason: SourceFailure | "no-file";
      readonly message: string;
    };

export interface ActivitySource {
  list(
    range: DateRange,
    credentials: IntervalsCredentials,
  ): Promise<SourceResult<readonly RemoteActivity[]>>;
  /** The original file; reason "no-file" when there is none (for example a Strava-sourced activity). */
  download(
    activity: RemoteActivity,
    credentials: IntervalsCredentials,
  ): Promise<SourceResult<Uint8Array>>;
}

/** The Rider's way to stop a sync: set `cancelled` and no further downloads start. */
export interface CancelToken {
  readonly cancelled: boolean;
}

export type ActivityOutcome =
  | { readonly id: string; readonly name: string; readonly status: "imported" }
  | {
      readonly id: string;
      readonly name: string;
      readonly status: "duplicate" | "recorded" | "no-file" | "failed";
      readonly message: string;
    };

export type SyncResult =
  | {
      readonly ok: false;
      readonly reason: SourceFailure | "no-credentials";
      readonly message: string;
    }
  | {
      readonly ok: true;
      /** "stopped" after a rate limit or authentication error; "cancelled" when the Rider cancelled. */
      readonly end: "complete" | "cancelled" | "stopped";
      readonly stopped?: {
        readonly reason: "rate-limit" | "authentication";
        readonly message: string;
      };
      readonly activities: readonly ActivityOutcome[];
    };

export const DEFAULT_CONCURRENCY = 3;
export const DEFAULT_SYNC_WEEKS = 6;

/**
 * The date range a sync offers first: since the Fitness starting date when the Rider
 * set one, otherwise the last 6 weeks. `now` is epoch milliseconds.
 */
export function defaultSyncRange(
  start: FitnessInput["start"],
  now: number,
): DateRange {
  const to = localDay(now);
  if (start && start.date <= to) return { from: start.date, to };
  const d = new Date(now);
  return {
    from: localDay(
      new Date(
        d.getFullYear(),
        d.getMonth(),
        d.getDate() - DEFAULT_SYNC_WEEKS * 7,
      ).getTime(),
    ),
    to,
  };
}

/** Progress of a running sync: activities listed, and how many have been dealt with. */
export interface SyncProgress {
  readonly total: number;
  readonly done: number;
}

const STOP_MESSAGES = {
  "rate-limit":
    "intervals.icu is limiting requests. Wait a while and sync again.",
  authentication:
    "intervals.icu did not accept your athlete ID and API key. Check them in your profile.",
} as const;

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

/**
 * Lists activities in the range, downloads each original file a few at a time and
 * imports it. Activities starting within the window of a Ride in the app are
 * skipped without downloading. A rate limit or authentication error stops the
 * sync; a missing file or a network failure affects only that activity. Cancelling
 * starts no further downloads and saves nothing more.
 */
export async function syncIntervalsIcu(
  range: DateRange,
  credentials: IntervalsCredentials | null,
  source: ActivitySource,
  thresholds: Thresholds,
  store: RideFileStore,
  options: {
    readonly cancel?: CancelToken;
    readonly concurrency?: number;
    readonly onProgress?: (progress: SyncProgress) => void;
  } = {},
): Promise<SyncResult> {
  if (!credentials) {
    return {
      ok: false,
      reason: "no-credentials",
      message:
        "Add your intervals.icu athlete ID and API key in your profile first.",
    };
  }
  const cancel = options.cancel ?? { cancelled: false };
  let listed: SourceResult<readonly RemoteActivity[]>;
  try {
    listed = await source.list(range, credentials);
  } catch {
    listed = {
      ok: false,
      reason: "network",
      message:
        "Could not reach intervals.icu. Check your connection and try again.",
    };
  }
  if (!listed.ok) {
    if (listed.reason === "no-file")
      return { ok: false, reason: "network", message: listed.message };
    return { ok: false, reason: listed.reason, message: listed.message };
  }

  const existing = (await listRides(store)).map((r) => r.startedAt);
  const outcomes = new Map<string, ActivityOutcome>();
  const queue = [...listed.value].sort((a, b) => a.startedAt - b.startedAt);
  let stopped:
    | { reason: "rate-limit" | "authentication"; message: string }
    | undefined;
  // Files are saved one at a time so duplicate checks never race.
  let saving: Promise<unknown> = Promise.resolve();

  const syncActivity = async (a: RemoteActivity): Promise<void> => {
    const base = { id: a.id, name: a.name };
    if (existing.some((t) => startsSameRide(t, a.startedAt))) {
      outcomes.set(a.id, {
        ...base,
        status: "recorded",
        message: "Already in the app",
      });
      return;
    }
    let got: SourceResult<Uint8Array>;
    try {
      got = await source.download(a, credentials);
    } catch (e) {
      got = { ok: false, reason: "network", message: errorMessage(e) };
    }
    if (!got.ok) {
      if (got.reason === "rate-limit" || got.reason === "authentication") {
        stopped ??= { reason: got.reason, message: STOP_MESSAGES[got.reason] };
      } else if (got.reason === "no-file") {
        outcomes.set(a.id, {
          ...base,
          status: "no-file",
          message: "No file available",
        });
      } else {
        outcomes.set(a.id, { ...base, status: "failed", message: got.message });
      }
      return;
    }
    if (cancel.cancelled) return;
    const bytes = got.value;
    const saved = saving.then(async () => {
      if (cancel.cancelled) return;
      const [r] = await importFitFiles(
        [{ name: a.name, bytes }],
        thresholds,
        store,
      );
      if (!r) return;
      outcomes.set(
        a.id,
        r.status === "imported"
          ? { ...base, status: "imported" }
          : { ...base, status: r.status, message: r.message },
      );
      if (r.status === "imported") existing.push(a.startedAt);
    });
    saving = saved.catch(() => undefined);
    await saved;
  };

  const total = queue.length;
  let done = 0;
  options.onProgress?.({ total, done });
  const worker = async (): Promise<void> => {
    for (;;) {
      if (cancel.cancelled || stopped) return;
      const next = queue.shift();
      if (!next) return;
      try {
        await syncActivity(next);
      } catch (e) {
        outcomes.set(next.id, {
          id: next.id,
          name: next.name,
          status: "failed",
          message: errorMessage(e),
        });
      }
      done++;
      options.onProgress?.({ total, done });
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY) },
      worker,
    ),
  );

  const activities = listed.value.flatMap((a) => outcomes.get(a.id) ?? []);
  const end = stopped ? "stopped" : cancel.cancelled ? "cancelled" : "complete";
  return stopped
    ? { ok: true, end, stopped, activities }
    : { ok: true, end, activities };
}
