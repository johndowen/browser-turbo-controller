import { type Analysis, analyseRide, type RideFileStore } from "@turbo/core";

export async function openAccountRide(
  rideFiles: RideFileStore,
  id: string,
  download: ((id: string) => Promise<string[] | null>) | undefined,
): Promise<Analysis> {
  if (!(await rideFiles.ids()).includes(id) && download) {
    const lines = await download(id);
    if (lines) return analyseRide(lines);
  }
  return analyseRide(await rideFiles.read(id));
}
