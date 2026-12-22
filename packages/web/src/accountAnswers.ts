import { focusManager, QueryClient } from "@tanstack/react-query";
import type { RideBests } from "@turbo/core";
import type { AccountBestsAnswer } from "./accountBests.js";
import { ANSWER_MAX_AGE } from "./accountCache.js";
import { fitnessQuery, refreshFitness } from "./accountFitness.js";
import type { AccountBandRide } from "./loadBaseline.js";
import {
  type AccountDurabilityRide,
  type AccountRideAnswer,
  fetchAccountBands,
  fetchAccountBests,
  fetchAccountDurability,
  fetchAccountRide,
  fetchAccountRideBests,
  fetchIncompleteCount,
  fetchStoredIndex,
  fetchStoredRide,
  type StoredIndex,
} from "./ridesSync.js";

const ANSWER_STALE_MS = 60_000;

export type AnswerToken = () => Promise<string | null>;

export function createAnswerClient(
  token: AnswerToken,
  fetcher: typeof fetch = (...args) => fetch(...args),
): QueryClient {
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: ANSWER_MAX_AGE } },
  });
  client.setQueryDefaults(["settings"], { gcTime: Infinity });
  client.setQueryDefaults(["calendar"], { staleTime: ANSWER_STALE_MS });
  client.setQueryDefaults(["fitness"], {
    staleTime: ANSWER_STALE_MS,
    queryFn: fitnessQuery(client, token, fetcher).queryFn,
  });
  return client;
}

const sharedLoader =
  <T>(client: QueryClient, key: string, fetchOnce: () => Promise<T | null>) =>
  async (): Promise<T | null> => {
    try {
      return await client.fetchQuery({
        queryKey: [key],
        staleTime: Infinity,
        queryFn: async () => {
          const value = await fetchOnce();
          if (value === null) throw new Error(`no ${key}`);
          return value;
        },
      });
    } catch {
      return null;
    }
  };

export const rideBestsLoader = (
  client: QueryClient,
  token: AnswerToken,
  fetcher: typeof fetch = fetch,
) =>
  sharedLoader<readonly RideBests[]>(
    client,
    "rideBests",
    fetchAccountRideBests(token, fetcher),
  );

export const accountBestsLoader = (
  client: QueryClient,
  token: AnswerToken,
  fetcher: typeof fetch = fetch,
) =>
  sharedLoader<AccountBestsAnswer>(
    client,
    "accountBests",
    fetchAccountBests(token, fetcher),
  );

export const accountBandsLoader = (
  client: QueryClient,
  token: AnswerToken,
  fetcher: typeof fetch = fetch,
) =>
  sharedLoader<readonly AccountBandRide[]>(
    client,
    "accountBands",
    fetchAccountBands(token, fetcher),
  );

export const durabilityLoader = (
  client: QueryClient,
  token: AnswerToken,
  fetcher: typeof fetch = fetch,
) =>
  sharedLoader<readonly AccountDurabilityRide[]>(
    client,
    "durability",
    fetchAccountDurability(token, fetcher),
  );

export const incompleteLoader = (
  client: QueryClient,
  token: AnswerToken,
  fetcher: typeof fetch = fetch,
) =>
  sharedLoader<number>(client, "incomplete", () =>
    fetchIncompleteCount(token, fetcher),
  );

const RIDE_ANSWER_KEYS = [
  "incomplete",
  "rideBests",
  "accountBests",
  "accountBands",
  "durability",
];

export function staleRideAnswers(client: QueryClient): void {
  for (const key of RIDE_ANSWER_KEYS)
    void client.invalidateQueries({ queryKey: [key], refetchType: "none" });
}

export function refreshAnswers(
  client: QueryClient,
  fromDay?: string | null,
): void {
  void client.invalidateQueries({ queryKey: ["calendar"] });
  void client.invalidateQueries({ queryKey: ["fitnessRides"] });
  if (fromDay !== null) staleRideAnswers(client);
  void refreshFitness(client);
}

export function markAnswersStale(client: QueryClient): void {
  void client.invalidateQueries({
    queryKey: ["calendar"],
    refetchType: "none",
  });
  void client.invalidateQueries({ queryKey: ["fitness"], refetchType: "none" });
}

export function refetchOnFocus(): void {
  focusManager.setEventListener((handleFocus) => {
    const onFocus = () => handleFocus(true);
    const onVisible = () => handleFocus();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  });
}

export const storedRideLoader =
  (
    client: QueryClient,
    token: AnswerToken,
    fetcher: typeof fetch = (...args) => fetch(...args),
    keep = true,
  ) =>
  async (id: string): Promise<string[] | null> => {
    const held = client.getQueryData(["storedRide", id]) !== undefined;
    try {
      return await client.fetchQuery({
        queryKey: ["storedRide", id],
        staleTime: Infinity,
        queryFn: async () => {
          const lines = await fetchStoredRide(token, fetcher)(id);
          if (lines === null) throw new Error("no stored ride");
          return lines;
        },
      });
    } catch {
      return null;
    } finally {
      if (!keep && !held) {
        client.removeQueries({ queryKey: ["storedRide", id], exact: true });
      }
    }
  };

export const storedIndexLoader =
  (
    client: QueryClient,
    token: AnswerToken,
    fetcher: typeof fetch = (...args) => fetch(...args),
  ) =>
  async (): Promise<StoredIndex | null> => {
    try {
      return await client.fetchQuery({
        queryKey: ["storedIndex"],
        staleTime: 0,
        queryFn: async () => {
          const t = await token();
          if (!t) throw new Error("no token");
          const index = await fetchStoredIndex(t, fetcher)();
          if (index === null) throw new Error("no stored index");
          return index;
        },
      });
    } catch {
      return null;
    }
  };

export const accountRideLoader =
  (
    client: QueryClient,
    token: AnswerToken,
    fetcher: typeof fetch = (...args) => fetch(...args),
  ) =>
  async (id: string): Promise<AccountRideAnswer> => {
    let answer: AccountRideAnswer = { kind: "failed" };
    try {
      return await client.fetchQuery({
        queryKey: ["accountRide", id],
        staleTime: Infinity,
        queryFn: async () => {
          answer = await fetchAccountRide(token, fetcher)(id);
          if (answer.kind !== "found") throw new Error("no account ride");
          return answer;
        },
      });
    } catch {
      return answer;
    }
  };
