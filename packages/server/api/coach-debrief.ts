import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clerkAuth } from "./_lib/auth.js";
import {
  neonRideDebriefDb,
  neonRideRecordsDb,
  neonRideSettingsDb,
  neonWorkoutRecordsDb,
} from "./_lib/db.js";
import { handleRideDebrief } from "./_lib/rideDebrief.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secretKey || !databaseUrl) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const { status, body } = await handleRideDebrief(
    {
      method: req.method ?? "POST",
      authorization: req.headers.authorization,
      body: req.body,
    },
    {
      auth: clerkAuth(secretKey),
      rides: neonRideRecordsDb(databaseUrl),
      settings: neonRideSettingsDb(databaseUrl),
      db: neonRideDebriefDb(databaseUrl),
      workouts: neonWorkoutRecordsDb(databaseUrl),
    },
  );
  res.status(status).json(body);
}
