import type { Auth } from "./auth.js";
import type { Reply } from "./workouts.js";

export interface AccountDb {
  deleteRider(userId: string): Promise<void>;
}
export interface AccountBlobs {
  removeAllFor(userId: string): Promise<void>;
}
export interface AccountIdentities {
  deleteUser(userId: string): Promise<void>;
}

export const ridePrefixFor = (userId: string) =>
  `rides/${encodeURIComponent(userId)}/`;

const refused = { status: 401, body: { error: "Sign in required." } };

export async function handleDeleteAccount(
  request: { method: string; authorization: string | undefined },
  deps: {
    auth: Auth;
    db: AccountDb;
    blobs: AccountBlobs;
    identities: AccountIdentities;
  },
): Promise<Reply> {
  if (request.method !== "DELETE")
    return { status: 405, body: { error: "Not allowed." } };
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  try {
    await deps.blobs.removeAllFor(identity.userId);
    await deps.db.deleteRider(identity.userId);
    await deps.identities.deleteUser(identity.userId);
    return { status: 200, body: { ok: true } };
  } catch {
    return {
      status: 503,
      body: { error: "Your data could not be deleted. Try again." },
    };
  }
}
