import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clerkAuth } from "./_lib/auth.js";
import { neonDb } from "./_lib/db.js";
import { whoAmI } from "./_lib/me.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secretKey || !databaseUrl) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const { status, body } = await whoAmI(req.headers.authorization, {
    auth: clerkAuth(secretKey),
    db: neonDb(databaseUrl),
  });
  res.status(status).json(body);
}
