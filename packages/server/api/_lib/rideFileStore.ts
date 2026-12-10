import type { AccountBlobs } from "./account.js";
import { vercelAccountBlobs, vercelRideBlobs } from "./blobStore.js";
import { neonRideFileStore } from "./neonRideFiles.js";
import type { RideBlobs } from "./rides.js";

export type RideFileStore =
  | {
      ok: true;
      kind: "neon" | "vercel-blob";
      rideBlobs: RideBlobs;
      accountBlobs: AccountBlobs;
    }
  | { ok: false; status: 500; body: { error: "unknown-ride-file-store" } };

export const chooseRideFileStore = (env: {
  RIDE_FILE_STORE?: string;
  DATABASE_URL: string;
  BLOB_READ_WRITE_TOKEN?: string;
}): RideFileStore => {
  const setting = env.RIDE_FILE_STORE;
  if (setting === undefined || setting === "" || setting === "neon")
    return { ok: true, kind: "neon", ...neonRideFileStore(env.DATABASE_URL) };
  if (setting === "vercel-blob") {
    const token = env.BLOB_READ_WRITE_TOKEN ?? "";
    return {
      ok: true,
      kind: "vercel-blob",
      rideBlobs: vercelRideBlobs(token),
      accountBlobs: vercelAccountBlobs(token),
    };
  }
  return {
    ok: false,
    status: 500,
    body: { error: "unknown-ride-file-store" },
  };
};
