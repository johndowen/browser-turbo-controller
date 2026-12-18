import {
  type BaselineRide,
  type RideFileStore,
  type RideSummary,
  type TrainingBaseline,
  trainingBaseline,
} from "@turbo/core";

export async function loadBaseline(input: {
  rideFiles?: Pick<RideFileStore, "read">;
  readRide?: Pick<RideFileStore, "read">;
  rides: readonly RideSummary[];
  accountRides: readonly RideSummary[];
  downloadRide: ((id: string) => Promise<string[] | null>) | undefined;
  ftp: number | null;
  today: string;
}): Promise<TrainingBaseline> {
  const reader = input.readRide ?? input.rideFiles;
  const own = new Set(input.rides.map((r) => r.id));
  const remote = input.accountRides.filter((r) => !own.has(r.id));
  const all = await Promise.all([
    ...input.rides.map(async (summary): Promise<BaselineRide> => {
      try {
        return {
          summary,
          lines: reader ? await reader.read(summary.id) : null,
        };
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

export interface AccountBandRide {
  readonly id: string;
  readonly hasPower: boolean;
  readonly powerBands: Readonly<Record<string, number>>;
}

function storedOf(
  result: AccountBandRide | undefined,
  fillPending: boolean,
): NonNullable<BaselineRide["stored"]> {
  if (result) return result.hasPower ? result.powerBands : "none";
  return fillPending ? "pending" : "none";
}

export function baselineFromAccount(input: {
  rides: readonly RideSummary[];
  accountRides: readonly RideSummary[];
  results: readonly AccountBandRide[];
  fillPending: boolean;
  ftp: number | null;
  today: string;
}): TrainingBaseline {
  const byId = new Map(input.results.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const all: BaselineRide[] = [];
  for (const summary of [...input.rides, ...input.accountRides]) {
    if (seen.has(summary.id)) continue;
    seen.add(summary.id);
    all.push({
      summary,
      lines: null,
      stored: storedOf(byId.get(summary.id), input.fillPending),
    });
  }
  return trainingBaseline({ rides: all, ftp: input.ftp, today: input.today });
}
