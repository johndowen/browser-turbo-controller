import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type FitnessDay, localDay, type RideSummary } from "@turbo/core";
import { useEffect } from "react";
import { fetchCalendarRange } from "./calendarRange.js";

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null
    ? Object.fromEntries(Object.entries(v))
    : {};

export async function fetchAccountFitness(
  fetcher: typeof fetch,
  token: string,
  since?: string,
): Promise<FitnessDay[]> {
  const url = since ? `/api/fitness?since=${since}` : "/api/fitness";
  const response = await fetcher(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`/api/fitness ${response.status}`);
  const body = asRecord(await response.json());
  return (Array.isArray(body.days) ? body.days : []).map((d): FitnessDay => {
    const o = asRecord(d);
    return {
      date: String(o.date),
      load: Number(o.load),
      fitness: Number(o.fitness),
      fatigue: Number(o.fatigue),
      form: Number(o.form),
    };
  });
}

export function useAccountFitness(
  token: (() => Promise<string | null>) | null,
  refreshKey?: unknown,
): readonly FitnessDay[] | undefined {
  const client = useQueryClient();
  // biome-ignore lint/correctness/useExhaustiveDependencies: a Ride upload or delete refreshes the answer
  useEffect(() => {
    void client.invalidateQueries(
      { queryKey: ["fitness"] },
      { cancelRefetch: false },
    );
  }, [client, refreshKey]);
  const query = useQuery({
    ...fitnessQuery(client, async () => (await token?.()) ?? null, fetch),
    enabled: token !== null,
  });
  return query.data;
}

export const fullNext = new WeakSet<QueryClient>();
export const fromDayNext = new WeakMap<QueryClient, string>();

const dayBefore = (day: string): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
const refreshes = new WeakMap<QueryClient, number>();

export function refreshFitness(client: QueryClient): Promise<void> {
  if (client.isFetching({ queryKey: ["fitness"] }) > 0) fullNext.add(client);
  refreshes.set(client, (refreshes.get(client) ?? 0) + 1);
  return client.invalidateQueries({
    queryKey: ["fitness"],
    refetchType: "all",
  });
}

export function fitnessQuery(
  client: QueryClient,
  token: () => Promise<string | null>,
  fetcher: typeof fetch,
) {
  return {
    queryKey: ["fitness"],
    queryFn: async (): Promise<FitnessDay[]> => {
      const started = refreshes.get(client) ?? 0;
      const held = client.getQueryData<readonly FitnessDay[]>(["fitness"]);
      const newest = held?.length ? held[held.length - 1]?.date : undefined;
      const from = fromDayNext.get(client);
      const back = from ? dayBefore(from) : undefined;
      let since: string | undefined;
      if (!fullNext.has(client) && newest) {
        since = back && back < newest ? back : newest;
      }
      fullNext.delete(client);
      const t = await token();
      if ((refreshes.get(client) ?? 0) !== started)
        throw new Error("Superseded by a newer Fitness refresh.");
      if (!t) throw new Error("Sign in required.");
      const days = await fetchAccountFitness(fetcher, t, since);
      if (!since || !held) return days;
      return [...held.filter((d) => d.date <= since), ...days];
    },
  };
}

export const ridesFullNext = new WeakSet<QueryClient>();
export const ridesFromDayNext = new WeakMap<QueryClient, string>();

export function fitnessRidesQuery(
  client: QueryClient,
  token: () => Promise<string | null>,
  fetcher: typeof fetch,
  now: () => number = Date.now,
) {
  return {
    queryKey: ["fitnessRides"],
    queryFn: async (): Promise<readonly RideSummary[]> => {
      const held = client.getQueryData<readonly RideSummary[]>([
        "fitnessRides",
      ]);
      const to = localDay(now());
      const whole = localDay(now() - 3650 * 86_400_000);
      let from = whole;
      if (!ridesFullNext.has(client) && held?.length) {
        const newest =
          held
            .map((r) => localDay(r.startedAt))
            .sort()
            .at(-1) ?? whole;
        const back = ridesFromDayNext.get(client);
        from = back && back < newest ? back : newest;
      }
      ridesFullNext.delete(client);
      ridesFromDayNext.delete(client);
      const t = await token();
      if (!t) throw new Error("Sign in required.");
      const got = (await fetchCalendarRange(fetcher, t, from, to)).rides;
      if (from === whole || !held) return got;
      return [...held.filter((r) => localDay(r.startedAt) < from), ...got];
    },
  };
}
