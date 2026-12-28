import type { QueryClient } from "@tanstack/react-query";
import {
  onlineManager,
  QueryClientContext,
  useQuery,
} from "@tanstack/react-query";
import type { Analysis, RideFacts, SaveAnswer } from "@turbo/core";
import { localDay } from "@turbo/core";
import { useContext, useSyncExternalStore } from "react";
import { accountBandsLoader, rideBestsLoader } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import { useAccountSettings, useSaveSetting } from "./accountSettings.js";
import { fetchCalendarRange } from "./calendarRange.js";
import { Button } from "./components.js";
import { debriefFacts } from "./debriefFacts.js";

export interface Debrief {
  readonly summary: string;
  readonly bests?: string;
  readonly built?: string;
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
    ...("bests" in v && typeof v.bests === "string" ? { bests: v.bests } : {}),
    ...("built" in v && typeof v.built === "string" ? { built: v.built } : {}),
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

export async function loadRideDebrief({
  client,
  token,
  fetcher,
  rideId,
  analysis,
  thresholdHeartRate,
}: {
  client: QueryClient;
  token: () => Promise<string | null>;
  fetcher: typeof fetch;
  rideId: string;
  analysis: Analysis;
  thresholdHeartRate: number | null;
}): Promise<Debrief | null> {
  const t = await token();
  if (!t) return null;
  const quietly = async <T,>(f: () => Promise<T>): Promise<T | null> => {
    try {
      return await f();
    } catch {
      return null;
    }
  };
  const to = localDay(analysis.startedAt);
  const from = localDay(analysis.startedAt - 3650 * 86_400_000);
  const [accountRides, bands, calendar] = await Promise.all([
    quietly(() => rideBestsLoader(client, token, fetcher)()),
    quietly(() => accountBandsLoader(client, token, fetcher)()),
    quietly(async () => (await fetchCalendarRange(fetcher, t, from, to)).rides),
  ]);
  return askDebrief(
    fetcher,
    t,
    rideId,
    debriefFacts({
      analysis,
      rideId,
      accountRides,
      thresholdHeartRate,
      fitnessRides: calendar,
      bands,
    }),
  );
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
      <h4>The Ride</h4>
      <p>{debrief.summary}</p>
      {debrief.bests?.trim() ? (
        <>
          <h4>Your bests</h4>
          <p>{debrief.bests}</p>
        </>
      ) : null}
      {debrief.built?.trim() ? (
        <>
          <h4>What it built</h4>
          <p>{debrief.built}</p>
        </>
      ) : null}
      <h4>Take away</h4>
      <p>{debrief.takeaway}</p>
    </section>
  );
}

export function DebriefStatus({
  state,
  onRetry,
}: {
  state: "writing" | "failed" | "offline";
  onRetry?: () => void;
}) {
  return (
    <section className="ride-debrief" aria-labelledby="ride-debrief-title">
      <h3 id="ride-debrief-title">Debrief</h3>
      {state === "failed" ? (
        <>
          <p role="alert">Your debrief could not be written.</p>
          <Button onClick={onRetry}>Try again</Button>
        </>
      ) : (
        <p role="status">
          {state === "writing"
            ? "Writing your debrief…"
            : "Your debrief will be written when you are back online."}
        </p>
      )}
    </section>
  );
}

export function DebriefOff({ onTurnOn }: { onTurnOn: () => void }) {
  return (
    <section className="ride-debrief" aria-labelledby="ride-debrief-title">
      <h3 id="ride-debrief-title">Debrief</h3>
      <p className="muted">Ride numbers only: no location, name or email.</p>
      <Button onClick={onTurnOn}>Turn on AI debrief</Button>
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
  const saveSetting = useSaveSetting(token);
  const ask = shouldAskDebrief({ rideId, switchOn: values?.rideDebrief });
  const query = useQuery({
    queryKey: ["rideDebrief", rideId, 2],
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled: token !== null && online && ask,
    queryFn: async () => {
      if (!client || !token) throw new Error("Sign in required.");
      const found = await loadRideDebrief({
        client,
        token,
        fetcher: fetch,
        rideId,
        analysis,
        thresholdHeartRate:
          typeof values?.thresholdHeartRate === "number"
            ? values.thresholdHeartRate
            : null,
      });
      if (found === null) throw new Error("No debrief.");
      return found;
    },
  });
  if (!ask) {
    if (values === undefined) return null;
    return (
      <DebriefOff
        onTurnOn={() => saveSetting.mutate({ key: "rideDebrief", value: true })}
      />
    );
  }
  if (query.data) return <DebriefSection debrief={query.data} />;
  if (query.isError)
    return (
      <DebriefStatus state="failed" onRetry={() => void query.refetch()} />
    );
  if (!online) return <DebriefStatus state="offline" />;
  return <DebriefStatus state="writing" />;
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
