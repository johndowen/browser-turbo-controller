import { focusManager, QueryClient } from "@tanstack/react-query";
import type { FitnessDay } from "@turbo/core";
import { ANSWER_MAX_AGE } from "./accountCache.js";
import { fetchAccountFitness } from "./accountFitness.js";

const ANSWER_STALE_MS = 60_000;

export type AnswerToken = () => Promise<string | null>;

const fullNext = new WeakSet<QueryClient>();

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
    queryFn: async () => {
      const t = await token();
      if (!t) throw new Error("Sign in required.");
      const held = client.getQueryData<readonly FitnessDay[]>(["fitness"]);
      const since =
        fullNext.has(client) || !held?.length
          ? undefined
          : held[held.length - 1]?.date;
      fullNext.delete(client);
      const days = await fetchAccountFitness(fetcher, t, since);
      if (!since || !held) return days;
      return [...held.filter((d) => d.date <= since), ...days];
    },
  });
  return client;
}

export function refreshAnswers(client: QueryClient): void {
  fullNext.add(client);
  void client.invalidateQueries({ queryKey: ["calendar"] });
  void client.invalidateQueries({ queryKey: ["fitness"], refetchType: "all" });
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
