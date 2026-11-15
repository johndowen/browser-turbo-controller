import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clerkAuth } from "./_lib/auth.js";
import { neonPlansDb } from "./_lib/db.js";
import { handlePlans } from "./_lib/plans.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secretKey || !databaseUrl) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const { status, body } = await handlePlans(
    {
      method: req.method ?? "GET",
      authorization: req.headers.authorization,
      body: req.body,
      now: Date.now(),
    },
    { auth: clerkAuth(secretKey), db: neonPlansDb(databaseUrl) },
  );
  res.status(status).json(body);
}
