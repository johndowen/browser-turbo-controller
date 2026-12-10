import type { Auth } from "./auth.js";
import { MAX_FUTURE_MS, MAX_TEXT_BYTES, type Reply } from "./workouts.js";

export interface StoredPlanRow {
  readonly id: string;
  readonly deleted: boolean;
  readonly name: string;
  readonly text: string;
  readonly load: number | null;
  readonly at: number;
}
export interface PlansDb {
  allPlans(userId: string): Promise<StoredPlanRow[]>;
  putPlan(userId: string, row: StoredPlanRow): Promise<void>;
  purgePlanMarkers(before: number): Promise<number>;
}

const refused = { status: 401, body: { error: "Sign in required." } };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function handlePlans(
  request: {
    method: string;
    authorization: string | undefined;
    body: unknown;
    now: number;
  },
  deps: { auth: Auth; db: PlansDb },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  try {
    if (request.method === "GET")
      return {
        status: 200,
        body: { plans: await deps.db.allPlans(identity.userId) },
      };
    if (request.method !== "PUT")
      return { status: 405, body: { error: "Not allowed." } };
    const c = request.body;
    if (typeof c !== "object" || c === null)
      return { status: 400, body: { error: "Bad change." } };
    const { id, deleted, name, text, load, at } = c as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      !DATE.test(id) ||
      typeof deleted !== "boolean" ||
      typeof name !== "string" ||
      typeof text !== "string" ||
      text.length > MAX_TEXT_BYTES ||
      (load !== null && (typeof load !== "number" || !Number.isFinite(load))) ||
      typeof at !== "number" ||
      !Number.isFinite(at)
    )
      return { status: 400, body: { error: "Bad change." } };
    if (at > request.now + MAX_FUTURE_MS)
      return { status: 422, body: { error: "That time is in the future." } };
    await deps.db.putPlan(identity.userId, {
      id,
      deleted,
      name: deleted ? "" : name,
      text: deleted ? "" : text,
      load: deleted ? null : (load as number | null),
      at,
    });
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { error: "The database is unavailable." } };
  }
}
