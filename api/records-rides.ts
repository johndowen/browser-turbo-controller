import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clerkAuth } from "./_lib/auth.js";
import { vercelRideBlobs } from "./_lib/blobStore.js";
import { neonRideRecordsDb } from "./_lib/db.js";
import { handleRideRecords } from "./_lib/rideRecords.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (!secretKey || !databaseUrl || !blobToken) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const id = req.query.id;
  const { status, body } = await handleRideRecords(
    {
      method: req.method ?? "GET",
      authorization: req.headers.authorization,
      query: {
        id: typeof id === "string" ? id : undefined,
        since:
          typeof req.query.since === "string" ? req.query.since : undefined,
      },
      body: req.body,
      now: Date.now(),
    },
    {
      auth: clerkAuth(secretKey),
      db: neonRideRecordsDb(databaseUrl),
      blobs: vercelRideBlobs(blobToken),
    },
  );
  res.status(status).json(body);
}
