import type { Auth } from "./auth.js";
import type { Db } from "./db.js";

export interface MeResponse {
  readonly status: number;
  readonly body: { userId: string; since: string } | { error: string };
}
export async function whoAmI(
  authorization: string | undefined,
  deps: { auth: Auth; db: Db },
): Promise<MeResponse> {
  const token = /^Bearer (.+)$/.exec(authorization ?? "")?.[1];
  if (!token) return { status: 401, body: { error: "Sign in required." } };
  const identity = await deps.auth.verify(token);
  if (!identity) return { status: 401, body: { error: "Sign in required." } };
  try {
    const rider = await deps.db.touchRider(identity.userId);
    return {
      status: 200,
      body: { userId: identity.userId, since: rider.createdAt },
    };
  } catch {
    return { status: 503, body: { error: "The database is unavailable." } };
  }
}
