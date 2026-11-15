import { createClerkClient } from "@clerk/backend";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleDeleteAccount } from "./_lib/account.js";
import { clerkAuth } from "./_lib/auth.js";
import { vercelAccountBlobs } from "./_lib/blobStore.js";
import { neonAccountDb } from "./_lib/db.js";

const isNotFound = (e: unknown) =>
  typeof e === "object" && e !== null && "status" in e && e.status === 404;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (!secretKey || !databaseUrl || !blobToken) {
    res.status(503).json({ error: "Accounts are not set up." });
    return;
  }
  const clerk = createClerkClient({ secretKey });
  const { status, body } = await handleDeleteAccount(
    { method: req.method ?? "GET", authorization: req.headers.authorization },
    {
      auth: clerkAuth(secretKey),
      db: neonAccountDb(databaseUrl),
      blobs: vercelAccountBlobs(blobToken),
      identities: {
        async deleteUser(userId) {
          try {
            await clerk.users.deleteUser(userId);
          } catch (e) {
            if (!isNotFound(e)) throw e;
          }
        },
      },
    },
  );
  res.status(status).json(body);
}
