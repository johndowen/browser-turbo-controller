import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clerkAuth } from "./_lib/auth.js";
import {
  neonPlanRecordsDb,
  neonRideRecordsDb,
  neonRideSettingsDb,
} from "./_lib/db.js";
import { handleIntervalsCalendar } from "./_lib/intervalsCalendar.js";
import { tokenCrypto } from "./_lib/tokenCrypto.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secretKey || !databaseUrl) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const tz = req.query.tz;
  const { status, body } = await handleIntervalsCalendar(
    {
      method: req.method ?? "GET",
      authorization: req.headers.authorization,
      query: { tz: typeof tz === "string" ? tz : undefined },
      now: Date.now(),
    },
    {
      auth: clerkAuth(secretKey),
      crypto: process.env.TOKEN_KEYS
        ? tokenCrypto(process.env.TOKEN_KEYS)
        : undefined,
      settings: neonRideSettingsDb(databaseUrl),
      plans: neonPlanRecordsDb(databaseUrl),
      rides: neonRideRecordsDb(databaseUrl),
      fetch,
    },
  );
  res.status(status).json(body);
}
