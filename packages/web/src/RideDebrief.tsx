import type { QueryClient } from "@tanstack/react-query";
import {
  onlineManager,
  QueryClientContext,
  useQuery,
} from "@tanstack/react-query";
import type { Analysis } from "@turbo/core";
import { localDay } from "@turbo/core";
import { useContext, useSyncExternalStore } from "react";
import { accountBandsLoader, rideBestsLoader } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import { useAccountSettings } from "./accountSettings.js";
import { fetchCalendarRange } from "./calendarRange.js";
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
