import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neonRidesDb } from "./_lib/db.js";
import { chooseRideFileStore } from "./_lib/rideFileStore.js";
import { handlePurgeRideFiles } from "./_lib/rides.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secret || !databaseUrl) {
    res.status(503).json({ error: "The cleanup is not set up." });
    return;
  }
  const store = chooseRideFileStore({
    RIDE_FILE_STORE: process.env.RIDE_FILE_STORE,
    DATABASE_URL: databaseUrl,
    BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN,
  });
  if (!store.ok) {
    res.status(store.status).json(store.body);
    return;
  }
  const { status, body } = await handlePurgeRideFiles(
    { authorization: req.headers.authorization, now: Date.now() },
    { db: neonRidesDb(databaseUrl), blobs: store.rideBlobs, secret },
  );
  res.status(status).json(body);
}
