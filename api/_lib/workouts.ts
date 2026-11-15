import type { Auth } from "./auth.js";

export const MARKER_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_FUTURE_MS = 60_000;
export const MAX_TEXT_BYTES = 100_000;

export interface StoredWorkoutRow {
  readonly id: string;
  readonly deleted: boolean;
  readonly name: string;
  readonly text: string;
  readonly at: number;
}
export interface WorkoutsDb {
  allWorkouts(userId: string): Promise<StoredWorkoutRow[]>;
  putWorkout(userId: string, row: StoredWorkoutRow): Promise<void>;
  purgeMarkers(before: number): Promise<number>;
}
export interface Reply {
  readonly status: number;
  readonly body: unknown;
}

const refused = { status: 401, body: { error: "Sign in required." } };

export async function handleWorkouts(
  request: {
    method: string;
    authorization: string | undefined;
    body: unknown;
    now: number;
  },
  deps: { auth: Auth; db: WorkoutsDb },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  try {
    if (request.method === "GET")
      return {
        status: 200,
        body: { workouts: await deps.db.allWorkouts(identity.userId) },
      };
    if (request.method !== "PUT")
      return { status: 405, body: { error: "Not allowed." } };
    const c = request.body;
    if (typeof c !== "object" || c === null)
      return { status: 400, body: { error: "Bad change." } };
    const { id, deleted, name, text, at } = c as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      id === "" ||
      id.length > 100 ||
      typeof deleted !== "boolean" ||
      typeof name !== "string" ||
      typeof text !== "string" ||
      text.length > MAX_TEXT_BYTES ||
      typeof at !== "number" ||
      !Number.isFinite(at)
    )
      return { status: 400, body: { error: "Bad change." } };
    if (at > request.now + MAX_FUTURE_MS)
      return { status: 422, body: { error: "That time is in the future." } };
    await deps.db.putWorkout(identity.userId, {
      id,
      deleted,
      name: deleted ? "" : name,
      text: deleted ? "" : text,
      at,
    });
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { error: "The database is unavailable." } };
  }
}

export async function handlePurge(
  request: { authorization: string | undefined; now: number },
  deps: { db: WorkoutsDb; secret: string },
): Promise<Reply> {
  if (request.authorization !== `Bearer ${deps.secret}`) return refused;
  try {
    const purged = await deps.db.purgeMarkers(request.now - MARKER_MS);
    return { status: 200, body: { purged } };
  } catch {
    return { status: 503, body: { error: "The database is unavailable." } };
  }
}
