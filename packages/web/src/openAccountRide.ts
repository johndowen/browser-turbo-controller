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

export const downloadRideFile =
  (token: () => Promise<string | null>, fetcher: typeof fetch = fetch) =>
  async (id: string): Promise<string[] | null> => {
    const t = await token();
    if (!t) return null;
    const response = await fetcher(
      `/api/records-rides?id=${encodeURIComponent(id)}`,
      { headers: { Authorization: `Bearer ${t}` } },
    );
    if (!response.ok) return null;
    const body: unknown = await response.json();
    const lines =
      typeof body === "object" && body !== null && "lines" in body
        ? body.lines
        : null;
    return Array.isArray(lines) && lines.every((l) => typeof l === "string")
      ? lines
      : null;
  };
