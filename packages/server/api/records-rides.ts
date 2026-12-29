import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clerkAuth } from "./_lib/auth.js";
import {
  neonDailyFitnessDb,
  neonRideRecordsDb,
  neonRideResultsDb,
  neonRideSettingsDb,
} from "./_lib/db.js";
import { chooseRideFileStore } from "./_lib/rideFileStore.js";
import { handleRideRecords } from "./_lib/rideRecords.js";

const one = (v: unknown) => (typeof v === "string" ? v : undefined);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secretKey || !databaseUrl) {
    res.status(503).json({ error: "Accounts are not set up." });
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
  const id = req.query.id;
  const { status, body } = await handleRideRecords(
    {
      method: req.method ?? "GET",
      authorization: req.headers.authorization,
      query: {
        id: typeof id === "string" ? id : undefined,
        since:
          typeof req.query.since === "string" ? req.query.since : undefined,
        bests: one(req.query.bests),
        bands: one(req.query.bands),
        drift: one(req.query.drift),
        durability: one(req.query.durability),
        rideBests: one(req.query.rideBests),
        ride: one(req.query.ride),
        stored: one(req.query.stored),
        route: one(req.query.route),
        from: one(req.query.from),
        to: one(req.query.to),
        fill: one(req.query.fill),
        incomplete: one(req.query.incomplete),
        limit: one(req.query.limit),
      },
      body: req.body,
      now: Date.now(),
    },
    {
      auth: clerkAuth(secretKey),
      db: neonRideRecordsDb(databaseUrl),
      blobs: store.rideBlobs,
      daily: neonDailyFitnessDb(databaseUrl),
      results: neonRideResultsDb(databaseUrl),
      settings: neonRideSettingsDb(databaseUrl),
    },
  );
  res.status(status).json(body);
}
