import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neonPlansDb, neonWorkoutsDb } from "./_lib/db.js";
import { handlePurge } from "./_lib/workouts.js";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secret || !databaseUrl) {
    res.status(503).json({ error: "The purge is not set up." });
    return;
  }
  const workouts = neonWorkoutsDb(databaseUrl);
  const plans = neonPlansDb(databaseUrl);
  const { status, body } = await handlePurge(
    { authorization: req.headers.authorization, now: Date.now() },
    {
      db: {
        ...workouts,
        purgeMarkers: async (before) =>
          (await workouts.purgeMarkers(before)) +
          (await plans.purgePlanMarkers(before)),
      },
      secret,
    },
  );
  res.status(status).json(body);
}
