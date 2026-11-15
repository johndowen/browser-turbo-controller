import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neonWorkoutsDb } from "./_lib/db.js";
import { handlePurge } from "./_lib/workouts.js";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secret || !databaseUrl) {
    res.status(503).json({ error: "The purge is not set up." });
    return;
  }
  const { status, body } = await handlePurge(
    { authorization: req.headers.authorization, now: Date.now() },
    { db: neonWorkoutsDb(databaseUrl), secret },
  );
  res.status(status).json(body);
}
