import {
  type BaselineRide,
  type RideFileStore,
  type RideSummary,
  type TrainingBaseline,
  trainingBaseline,
} from "@turbo/core";

export async function loadBaseline(input: {
  rideFiles: Pick<RideFileStore, "read">;
  rides: readonly RideSummary[];
  accountRides: readonly RideSummary[];
  downloadRide: ((id: string) => Promise<string[] | null>) | undefined;
  ftp: number | null;
  today: string;
}): Promise<TrainingBaseline> {
  const own = new Set(input.rides.map((r) => r.id));
  const remote = input.accountRides.filter((r) => !own.has(r.id));
  const all = await Promise.all([
    ...input.rides.map(async (summary): Promise<BaselineRide> => {
      try {
        return { summary, lines: await input.rideFiles.read(summary.id) };
      } catch {
        return { summary, lines: null };
      }
    }),
    ...remote.map(async (summary): Promise<BaselineRide> => {
      try {
        return {
          summary,
          lines: (await input.downloadRide?.(summary.id)) ?? null,
        };
      } catch {
        return { summary, lines: null };
      }
    }),
  ]);
  return trainingBaseline({ rides: all, ftp: input.ftp, today: input.today });
}
