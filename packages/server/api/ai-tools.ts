import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleAiTools } from "./_lib/aiTools.js";
import { clerkAuth } from "./_lib/auth.js";
import { neonAiToolsDb } from "./_lib/db.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secretKey || !databaseUrl) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const clientId = req.query.clientId;
  const { status, body } = await handleAiTools(
    {
      method: req.method ?? "GET",
      authorization: req.headers.authorization,
      query: { clientId: typeof clientId === "string" ? clientId : undefined },
    },
    { auth: clerkAuth(secretKey), db: neonAiToolsDb(databaseUrl) },
  );
  res.status(status).json(body);
}
