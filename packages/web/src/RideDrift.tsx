import { QueryClientContext, useQuery } from "@tanstack/react-query";
import { useContext } from "react";
import { durabilityLoader } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";

const NBSP = "\u00a0";

function DriftQuery({
  rideId,
  client,
}: {
  rideId: string;
  client: NonNullable<React.ContextType<typeof QueryClientContext>>;
}) {
  const { token } = useAccountAuth();
  const query = useQuery({
    queryKey: ["rideDrift"],
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled: token !== null,
    queryFn: async () => {
      if (!token) throw new Error("Sign in required.");
      const found = await durabilityLoader(client, token)();
      if (found === null) throw new Error("No drift.");
      return found;
    },
  });
  if (query.data === undefined) return null;
  const entry = query.data.find((r) => r.id === rideId);
  const decoupling = entry?.decoupling ?? null;
  const threshold = entry?.threshold ?? null;
  if (decoupling === null && threshold === null) {
    return null;
  }
  return (
    <section className="ride-drift" aria-label="Heart-rate drift">
      <h3>Heart-rate drift</h3>
      {decoupling === null ? null : (
        <>
          <p>
            <strong>{decoupling.toFixed(1)}%</strong> over this Ride's longest
            steady effort.
          </p>
          <p>
            {decoupling < 5
              ? "Under 5%: heart rate held steady against power, a sign of good endurance."
              : "5% or more: heart rate rose against power, so this effort was near the edge of your endurance."}
          </p>
        </>
      )}
      {threshold === null ? null : (
        <p>
          {`Hard reps: ${threshold.reps} × ${threshold.minutes}${NBSP}min at ${threshold.watts}${NBSP}W, heart rate ${threshold.rise >= 0 ? "rose" : "fell"} ${Math.abs(threshold.rise)}${NBSP}bpm from the first to the last.`}
        </p>
      )}
    </section>
  );
}

export function RideDriftPanel({ rideId }: { rideId: string }) {
  const client = useContext(QueryClientContext);
  if (!client) return null;
  return <DriftQuery rideId={rideId} client={client} />;
}
