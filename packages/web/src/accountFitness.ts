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
): Promise<FitnessDay[]> {
  const response = await fetcher("/api/fitness", {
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

export function refreshFitness(client: QueryClient): Promise<void> {
  return client.invalidateQueries({
    queryKey: ["fitness"],
    refetchType: "all",
  });
}

export function fitnessQuery(
  _client: QueryClient,
  token: () => Promise<string | null>,
  fetcher: typeof fetch,
) {
  return {
    queryKey: ["fitness"],
    queryFn: async (): Promise<FitnessDay[]> => {
      const t = await token();
      if (!t) throw new Error("Sign in required.");
      return fetchAccountFitness(fetcher, t);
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
