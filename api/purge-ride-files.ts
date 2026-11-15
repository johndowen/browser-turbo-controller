import type { VercelRequest, VercelResponse } from "@vercel/node";
import { vercelRideBlobs } from "./_lib/blobStore.js";
import { neonRidesDb } from "./_lib/db.js";
import { handlePurgeRideFiles } from "./_lib/rides.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  const databaseUrl = process.env.DATABASE_URL;
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (!secret || !databaseUrl || !blobToken) {
    res.status(503).json({ error: "The cleanup is not set up." });
    return;
  }
  const { status, body } = await handlePurgeRideFiles(
    { authorization: req.headers.authorization, now: Date.now() },
    { db: neonRidesDb(databaseUrl), blobs: vercelRideBlobs(blobToken), secret },
  );
  res.status(status).json(body);
}
