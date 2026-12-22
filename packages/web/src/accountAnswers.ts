import { focusManager, QueryClient } from "@tanstack/react-query";
import type { RideBests } from "@turbo/core";
import { ANSWER_MAX_AGE } from "./accountCache.js";
import {
  fitnessQuery,
  fromDayNext,
  fullNext,
  refreshFitness,
  ridesFromDayNext,
  ridesFullNext,
} from "./accountFitness.js";
import { fetchAccountRideBests } from "./ridesSync.js";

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
  if (fromDay !== null)
    void client.invalidateQueries({
      queryKey: ["rideBests"],
      refetchType: "none",
    });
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
