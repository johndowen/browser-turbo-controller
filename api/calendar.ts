import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clerkAuth } from "./_lib/auth.js";
import { handleCalendarRange } from "./_lib/calendarRange.js";
import {
  neonDailyFitnessDb,
  neonPlanRecordsDb,
  neonRideRecordsDb,
} from "./_lib/db.js";

const one = (v: unknown) => (typeof v === "string" ? v : undefined);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secretKey || !databaseUrl) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const { status, body } = await handleCalendarRange(
    {
      method: req.method ?? "GET",
      authorization: req.headers.authorization,
      query: {
        from: one(req.query.from),
        to: one(req.query.to),
        tz: one(req.query.tz),
      },
      now: Date.now(),
    },
    {
      auth: clerkAuth(secretKey),
      rides: neonRideRecordsDb(databaseUrl),
      plans: neonPlanRecordsDb(databaseUrl),
      daily: neonDailyFitnessDb(databaseUrl),
    },
  );
  res.status(status).json(body);
}
