import { focusManager, QueryClient } from "@tanstack/react-query";
import type { RideBests } from "@turbo/core";
import type { AccountBestsAnswer } from "./accountBests.js";
import { ANSWER_MAX_AGE } from "./accountCache.js";
import {
  fitnessQuery,
  fromDayNext,
  fullNext,
  refreshFitness,
  ridesFromDayNext,
  ridesFullNext,
} from "./accountFitness.js";
import type { AccountBandRide } from "./loadBaseline.js";
import {
  type AccountDurabilityRide,
  fetchAccountBands,
  fetchAccountBests,
  fetchAccountDurability,
  fetchAccountRideBests,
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

export const rideBestsLoader =
  (client: QueryClient, token: AnswerToken, fetcher: typeof fetch = fetch) =>
  async (): Promise<readonly RideBests[] | null> => {
    try {
      return await client.fetchQuery({
        queryKey: ["rideBests"],
        staleTime: Infinity,
        queryFn: async () => {
          const rides = await fetchAccountRideBests(token, fetcher)();
          if (rides === null) throw new Error("no ride bests");
          return rides;
        },
      });
    } catch {
      return null;
    }
  };

const sharedLoader =
  <T>(key: string, fetchOnce: () => Promise<T | null>) =>
  (client: QueryClient) =>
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

export const accountBestsLoader = (
  client: QueryClient,
  token: AnswerToken,
  fetcher: typeof fetch = fetch,
) =>
  sharedLoader<AccountBestsAnswer>(
    "accountBests",
    fetchAccountBests(token, fetcher),
  )(client);

export const accountBandsLoader = (
  client: QueryClient,
  token: AnswerToken,
  fetcher: typeof fetch = fetch,
) =>
  sharedLoader<readonly AccountBandRide[]>(
    "accountBands",
    fetchAccountBands(token, fetcher),
  )(client);

export const durabilityLoader = (
  client: QueryClient,
  token: AnswerToken,
  fetcher: typeof fetch = fetch,
) =>
  sharedLoader<readonly AccountDurabilityRide[]>(
    "durability",
    fetchAccountDurability(token, fetcher),
  )(client);

const RIDE_ANSWER_KEYS = [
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
  if (fromDay === undefined) {
    fullNext.add(client);
    ridesFullNext.add(client);
  } else if (fromDay === null) {
    fromDayNext.delete(client);
    ridesFromDayNext.delete(client);
  } else {
    fromDayNext.set(client, fromDay);
    ridesFromDayNext.set(client, fromDay);
  }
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
