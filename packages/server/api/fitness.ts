import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clerkAuth } from "./_lib/auth.js";
import { handleFitness } from "./_lib/dailyFitness.js";
import {
  neonDailyFitnessDb,
  neonPlanRecordsDb,
  neonRideRecordsDb,
  neonSettingRecordsDb,
  neonSettingsDb,
} from "./_lib/db.js";

const one = (v: unknown) => (typeof v === "string" ? v : undefined);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secretKey || !databaseUrl) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const { status, body } = await handleFitness(
    {
      method: req.method ?? "GET",
      authorization: req.headers.authorization,
      query: {
        from: one(req.query.from),
        to: one(req.query.to),
        since: one(req.query.since),
      },
      now: Date.now(),
    },
    {
      auth: clerkAuth(secretKey),
      daily: neonDailyFitnessDb(databaseUrl),
      rides: neonRideRecordsDb(databaseUrl),
      plans: neonPlanRecordsDb(databaseUrl),
      settings: neonSettingRecordsDb(databaseUrl),
      legacySettings: neonSettingsDb(databaseUrl),
    },
  );
  res.status(status).json(body);
}
