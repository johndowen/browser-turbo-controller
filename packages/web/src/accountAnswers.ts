import { focusManager, QueryClient } from "@tanstack/react-query";
import { ANSWER_MAX_AGE } from "./accountCache.js";
import {
  fitnessQuery,
  fromDayNext,
  fullNext,
  refreshFitness,
  ridesFromDayNext,
  ridesFullNext,
} from "./accountFitness.js";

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
