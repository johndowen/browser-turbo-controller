import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  LoadSource,
  PlannedWorkout,
  PowerSlice,
  RideBlock,
  RideSummary,
  RouteShapePoint,
} from "@turbo/core";
import { importedServerId, localDay } from "@turbo/core";
import { useEffect, useState } from "react";

export interface AccountWeek {
  readonly weekStart: string;
  readonly rideCount: number;
  readonly durationSeconds: number;
  readonly distanceMeters: number;
  readonly load: number;
  readonly plannedLoad: number;
  readonly riddenLoad: number;
  readonly projected?:
    | { fitness: number; fatigue: number; form: number }
    | undefined;
}

export interface CalendarRange {
  readonly weeks?: readonly AccountWeek[] | undefined;
  readonly rides: readonly RideSummary[];
  readonly plans: readonly PlannedWorkout[];
}

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null
    ? Object.fromEntries(Object.entries(v))
    : {};
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

const SOURCES: readonly LoadSource[] = [
  "power",
  "heart rate",
  "entered",
  "none",
];
const sourceOf = (v: unknown, fallback: LoadSource): LoadSource =>
  SOURCES.find((x) => x === v) ?? fallback;
const sliceOf = (v: unknown): PowerSlice[] => {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const o = asRecord(x);
    return typeof o.percentOfFtp === "number" && typeof o.zone === "number"
      ? [{ percentOfFtp: o.percentOfFtp, zone: o.zone }]
      : [];
  });
};

const blocksOf = (v: unknown): RideBlock[] | null => {
  if (!Array.isArray(v) || v.length === 0) return null;
  const out: RideBlock[] = [];
  for (const b of v) {
    const o = asRecord(b);
    if (
      typeof o.seconds !== "number" ||
      !(o.seconds > 0) ||
      typeof o.fromPercent !== "number" ||
      typeof o.toPercent !== "number"
    )
      return null;
    out.push({
      seconds: o.seconds,
      fromPercent: o.fromPercent,
      toPercent: o.toPercent,
    });
  }
  return out;
};

const shapeOf = (v: unknown): RouteShapePoint[] | null => {
  if (!Array.isArray(v) || v.length < 2) return null;
  const out: RouteShapePoint[] = [];
  for (const p of v) {
    if (
      !Array.isArray(p) ||
      typeof p[0] !== "number" ||
      typeof p[1] !== "number" ||
      (p[2] !== null && typeof p[2] !== "number")
    )
      return null;
    out.push([p[0], p[1], p[2]]);
  }
  return out;
};

const toSummary = (raw: unknown): RideSummary => {
  const r = asRecord(raw);
  const s = asRecord(r.summary);
  const has = typeof s.name === "string";
  const pick = (k: string) => (has ? s : r)[k];
  const shape = has ? shapeOf(s.routeShape) : null;
  const blocks = has ? blocksOf(s.blocks) : null;
  return {
    id: String(r.id),
    name: String(pick("name")),
    startedAt: Number(pick("startedAt")),
    durationSeconds: Number(pick("durationSeconds")),
    load: num(pick("load")),
    plannedLoad: has ? num(s.plannedLoad) : null,
    loadSource: sourceOf(s.loadSource, num(r.load) === null ? "none" : "power"),
    outdoor: has ? s.outdoor === true : false,
    averagePower: has ? num(s.averagePower) : null,
    averageHeartRate: has ? num(s.averageHeartRate) : null,
    distanceMeters: has ? num(s.distanceMeters) : null,
    powerGraph: has ? sliceOf(s.powerGraph) : [],
    ...(shape ? { routeShape: shape } : {}),
    ...(blocks ? { blocks } : {}),
  };
};

const projectedOf = (v: unknown): AccountWeek["projected"] => {
  const o = asRecord(v);
  return typeof o.fitness === "number" &&
    typeof o.fatigue === "number" &&
    typeof o.form === "number"
    ? { fitness: o.fitness, fatigue: o.fatigue, form: o.form }
    : undefined;
};

export async function fetchCalendarRange(
  fetcher: typeof fetch,
  token: string,
  from: string,
  to: string,
  tzMinutes = new Date().getTimezoneOffset(),
): Promise<CalendarRange> {
  const response = await fetcher(
    `/api/calendar?from=${from}&to=${to}&tz=${tzMinutes}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) throw new Error(`/api/calendar ${response.status}`);
  const body = asRecord(await response.json());
  const rides = Array.isArray(body.rides) ? body.rides : [];
  const plans = Array.isArray(body.plans) ? body.plans : [];
  const weeks = Array.isArray(body.weeks)
    ? body.weeks.map((w): AccountWeek => {
        const o = asRecord(w);
        return {
          weekStart: String(o.weekStart),
          rideCount: Number(o.rideCount),
          durationSeconds: Number(o.durationSeconds),
          distanceMeters: Number(o.distanceMeters),
          load: Number(o.load),
          plannedLoad: Number(o.plannedLoad),
          riddenLoad: Number(o.riddenLoad),
          projected: projectedOf(o.projected),
        };
      })
    : undefined;
  return {
    weeks,
    rides: rides.map(toSummary),
    plans: plans.map((p) => {
      const o = asRecord(p);
      return {
        date: String(o.date),
        name: String(o.name),
        text: String(o.text),
        load: num(o.load),
        createdWith: typeof o.createdWith === "string" ? o.createdWith : null,
        planName: typeof o.planName === "string" ? o.planName : null,
      };
    }),
  };
}

export type CalendarListShown =
  | "ready"
  | "loading"
  | "failed"
  | "offline"
  | "device";

export function calendarListShown(q: {
  online: boolean;
  auth: "unknown" | "in" | "out";
  status: "pending" | "success" | "error";
  loadedThisOpening: boolean;
  holdsJustFinished: boolean;
}): CalendarListShown {
  if (q.auth === "out") return "device";
  if (!q.online) return "offline";
  if (q.holdsJustFinished && q.status !== "pending") return "ready";
  if (q.loadedThisOpening && q.status === "success") return "ready";
  if (q.loadedThisOpening && q.status === "error") return "failed";
  return "loading";
}

export function useCalendarRange(
  token: (() => Promise<string | null>) | null,
  from: string,
  to: string,
  refreshKey?: unknown,
  justFinishedId?: string,
  auth: "unknown" | "in" | "out" = "unknown",
  online = true,
): {
  range: CalendarRange | undefined;
  shown: CalendarListShown;
  retry: () => void;
} {
  const client = useQueryClient();
  const [opening, setOpening] = useState<"no" | "failed" | "ok">("no");
  const [attempt, setAttempt] = useState(0);
  const queryKey = ["calendar", from, to];
  const queryFn = async () => {
    const t = await token?.();
    if (!t) throw new Error("Sign in required.");
    return fetchCalendarRange(fetch, t, from, to);
  };
  const signedIn = token !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a Ride upload or delete refreshes the answer
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    void client
      .cancelQueries({ queryKey: ["calendar"] })
      .then(() =>
        client.fetchQuery({ queryKey, queryFn, retry: false, staleTime: 0 }),
      )
      .then(
        () => {
          if (live) setOpening("ok");
        },
        () => {
          if (live) setOpening("failed");
        },
      );
    return () => {
      live = false;
    };
  }, [client, refreshKey, attempt, signedIn]);
  const query = useQuery({
    queryKey,
    enabled: signedIn && opening === "ok",
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    queryFn,
  });
  const wire =
    justFinishedId === undefined ? null : importedServerId(justFinishedId);
  const shown = calendarListShown({
    online,
    auth,
    status: query.status,
    loadedThisOpening: opening !== "no",
    holdsJustFinished:
      justFinishedId !== undefined &&
      (query.data?.rides.some(
        (r) => r.id === justFinishedId || r.id === wire,
      ) ??
        false),
  });
  const range =
    shown === "ready" || shown === "offline" ? query.data : undefined;
  return {
    range,
    shown,
    retry: () => {
      setOpening("no");
      setAttempt((n) => n + 1);
    },
  };
}

const DAY_MS = 86_400_000;
const WHOLE_HISTORY_DAYS = 36_500;

export function calendarListRange(): readonly [string, string] {
  const now = Date.now();
  return [
    localDay(now - WHOLE_HISTORY_DAYS * DAY_MS),
    localDay(now + WHOLE_HISTORY_DAYS * DAY_MS),
  ] as const;
}
