import {
  onlineManager,
  QueryClientContext,
  useQuery,
} from "@tanstack/react-query";
import type { Analysis, RideBests, RideFacts, SaveAnswer } from "@turbo/core";
import { useContext, useSyncExternalStore } from "react";
import { rideBestsLoader } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import { useAccountSettings } from "./accountSettings.js";
import { debriefFacts } from "./debriefFacts.js";

export interface Debrief {
  readonly summary: string;
  readonly takeaway: string;
  readonly suggestedWorkoutIds?: readonly string[];
  readonly newWorkoutText?: string;
}

const soundDebrief = (v: unknown): Debrief | null => {
  if (typeof v !== "object" || v === null) return null;
  if (!("summary" in v) || typeof v.summary !== "string") return null;
  if (!("takeaway" in v) || typeof v.takeaway !== "string") return null;
  return {
    summary: v.summary,
    takeaway: v.takeaway,
    ...("suggestedWorkoutIds" in v &&
    Array.isArray(v.suggestedWorkoutIds) &&
    v.suggestedWorkoutIds.every((id) => typeof id === "string")
      ? { suggestedWorkoutIds: v.suggestedWorkoutIds }
      : {}),
    ...("newWorkoutText" in v && typeof v.newWorkoutText === "string"
      ? { newWorkoutText: v.newWorkoutText }
      : {}),
  };
};

export async function askDebrief(
  fetcher: typeof fetch,
  token: string,
  rideId: string,
  facts: RideFacts,
): Promise<Debrief | null> {
  const attempt = async (): Promise<SaveAnswer<Debrief | null>> => {
    try {
      const response = await fetcher("/api/coach-debrief", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ rideId, facts }),
      });
      if (response.status >= 500) return { kind: "failed" };
      if (response.status !== 200)
        return { kind: "refused", reason: String(response.status) };
      const body: unknown = await response.json();
      const debrief =
        typeof body === "object" && body !== null && "debrief" in body
          ? soundDebrief(body.debrief)
          : null;
      return { kind: "saved", value: debrief };
    } catch {
      return { kind: "failed" };
    }
  };
  const answer = await attempt();
  return answer.kind === "saved" ? answer.value : null;
}

export function shouldAskDebrief({
  switchOn,
}: {
  rideId: string;
  switchOn: unknown;
}): boolean {
  return switchOn === true;
}

export function DebriefSection({ debrief }: { debrief: Debrief }) {
  return (
    <section className="ride-debrief" aria-labelledby="ride-debrief-title">
      <h3 id="ride-debrief-title">Debrief</h3>
      <p>{debrief.summary}</p>
      <p>
        <strong>Take away:</strong> {debrief.takeaway}
      </p>
    </section>
  );
}

function DebriefQuery({
  rideId,
  analysis,
}: {
  rideId: string;
  analysis: Analysis;
}) {
  const client = useContext(QueryClientContext);
  const { token } = useAccountAuth();
  const values = useAccountSettings(token);
  const online = useSyncExternalStore(
    onlineManager.subscribe,
    () => onlineManager.isOnline(),
    () => onlineManager.isOnline(),
  );
  const ask = shouldAskDebrief({ rideId, switchOn: values?.rideDebrief });
  const query = useQuery({
    queryKey: ["rideDebrief", rideId],
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled: token !== null && online && ask,
    queryFn: async () => {
      const t = await token?.();
      if (!t) throw new Error("Sign in required.");
      let accountRides: readonly RideBests[] | null = null;
      try {
        if (client && token)
          accountRides = await rideBestsLoader(client, token)();
      } catch {}
      const found = await askDebrief(
        fetch,
        t,
        rideId,
        debriefFacts({
          analysis,
          rideId,
          accountRides,
          thresholdHeartRate:
            typeof values?.thresholdHeartRate === "number"
              ? values.thresholdHeartRate
              : null,
        }),
      );
      if (found === null) throw new Error("No debrief.");
      return found;
    },
  });
  return ask && query.data ? <DebriefSection debrief={query.data} /> : null;
}

export function RideDebriefPanel({
  rideId,
  analysis,
}: {
  rideId: string;
  analysis: Analysis;
}) {
  const client = useContext(QueryClientContext);
  if (!client) return null;
  return <DebriefQuery rideId={rideId} analysis={analysis} />;
}
