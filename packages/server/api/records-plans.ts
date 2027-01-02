import { waitUntil } from "@vercel/functions";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clerkAuth } from "./_lib/auth.js";
import {
  neonPlanRecordsDb,
  neonRideRecordsDb,
  neonRideSettingsDb,
} from "./_lib/db.js";
import { handlePlanRecords } from "./_lib/planRecords.js";
import { tokenCrypto } from "./_lib/tokenCrypto.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secretKey || !databaseUrl) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const id = req.query.id;
  const { status, body } = await handlePlanRecords(
    {
      method: req.method ?? "GET",
      authorization: req.headers.authorization,
      query: {
        id: typeof id === "string" ? id : undefined,
        plan: typeof req.query.plan === "string" ? req.query.plan : undefined,
      },
      body: req.body,
      now: Date.now(),
    },
    {
      auth: clerkAuth(secretKey),
      db: neonPlanRecordsDb(databaseUrl),
      rides: neonRideRecordsDb(databaseUrl),
      settings: neonRideSettingsDb(databaseUrl),
      crypto: process.env.TOKEN_KEYS
        ? tokenCrypto(process.env.TOKEN_KEYS)
        : undefined,
      fetch,
      later: (p) => waitUntil(p),
    },
  );
  res.status(status).json(body);
}
