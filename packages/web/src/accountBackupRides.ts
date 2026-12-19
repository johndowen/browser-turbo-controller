import { outdoorRideId, readOutdoorRide } from "@turbo/core";

export type AccountRideIndex = {
  ids: readonly string[];
  missing: readonly { id: string; name?: string; preparing?: boolean }[];
};

export type AccountBackupRides = {
  rideIds: string[];
  readRide: (id: string) => Promise<string[]>;
  unnamed: string[];
  preparing: string[];
};

export async function accountBackupRides(args: {
  index: AccountRideIndex;
  read: (id: string) => Promise<string[] | null>;
}): Promise<AccountBackupRides> {
  const lines = new Map<string, string[]>();
  const failed: string[] = [];
  for (const id of args.index.ids) {
    const got = await args.read(id);
    if (!got) {
      failed.push(id);
      continue;
    }
    const outdoor = readOutdoorRide(got);
    lines.set(outdoor ? outdoorRideId(outdoor) : id, got);
  }
  return {
    rideIds: [...lines.keys()],
    readRide: async (id) => lines.get(id) ?? [],
    preparing: args.index.missing
      .filter((m) => m.preparing === true)
      .map((m) => m.name || m.id),
    unnamed: [
      ...args.index.missing
        .filter((m) => m.preparing !== true)
        .map((m) => m.name || m.id),
      ...failed,
    ],
  };
}
