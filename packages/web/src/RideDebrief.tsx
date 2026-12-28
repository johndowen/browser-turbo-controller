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
import { useAccountSettings } from "./accountSettings.js";
import { fetchCalendarRange } from "./calendarRange.js";
import { Button } from "./components.js";
import { debriefFacts } from "./debriefFacts.js";
import { writeDebrief } from "./debriefText.js";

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
      {debrief.summary.trim() ? (
        <>
          <h4>The Ride</h4>
          <p>{debrief.summary}</p>
        </>
      ) : null}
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
      {debrief.takeaway.trim() ? (
        <>
          <h4>Take away</h4>
          <p>{debrief.takeaway}</p>
        </>
      ) : null}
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

export function RideDebriefPanel({
  rideId,
  analysis,
}: {
  rideId: string;
  analysis: Analysis;
}) {
  const client = useContext(QueryClientContext);
  if (!client) return null;
  return <DebriefWritten client={client} rideId={rideId} analysis={analysis} />;
}

function DebriefWritten({
  client,
  rideId,
  analysis,
}: {
  client: QueryClient;
  rideId: string;
  analysis: Analysis;
}) {
  const { token } = useAccountAuth();
  const values = useAccountSettings(token);
  const online = useSyncExternalStore(
    onlineManager.subscribe,
    () => onlineManager.isOnline(),
    () => onlineManager.isOnline(),
  );
  const account = useQuery({
    queryKey: ["debriefAccount", rideId],
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled: token !== null && online,
    queryFn: async () => {
      if (token === null) return null;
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
      const [accountRides, bands, fitnessRides] = await Promise.all([
        quietly(() => rideBestsLoader(client, token, fetch)()),
        quietly(() => accountBandsLoader(client, token, fetch)()),
        quietly(
          async () => (await fetchCalendarRange(fetch, t, from, to)).rides,
        ),
      ]);
      return { accountRides, bands, fitnessRides };
    },
  });
  const debrief = writeDebrief(
    debriefFacts({
      analysis,
      rideId,
      thresholdHeartRate:
        typeof values?.thresholdHeartRate === "number"
          ? values.thresholdHeartRate
          : null,
      accountRides: account.data?.accountRides ?? null,
      fitnessRides: account.data?.fitnessRides ?? null,
      bands: account.data?.bands ?? null,
    }),
  );
  return debrief ? <DebriefSection debrief={debrief} /> : null;
}
