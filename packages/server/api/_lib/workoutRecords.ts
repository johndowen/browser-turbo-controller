import type { Auth } from "./auth.js";
import { MAX_FUTURE_MS, MAX_TEXT_BYTES, type Reply } from "./workouts.js";

const ID = /^[A-Za-z0-9_-]{1,100}$/;

export interface WorkoutRecordRow {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly at: number;
  readonly createdWith?: string | null;
}
export interface WorkoutRecordsDb {
  list(userId: string): Promise<WorkoutRecordRow[]>;
  put(userId: string, row: WorkoutRecordRow): Promise<void>;
  remove(userId: string, id: string): Promise<void>;
}

const refused = { status: 401, body: { error: "Sign in required." } };

export async function handleWorkoutRecords(
  request: {
    method: string;
    authorization: string | undefined;
    query: { id?: string };
    body: unknown;
    now: number;
  },
  deps: { auth: Auth; db: WorkoutRecordsDb },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  const { userId } = identity;
  try {
    if (request.method === "GET")
      return {
        status: 200,
        body: { workouts: await deps.db.list(userId) },
      };
    if (request.method === "DELETE") {
      const id = request.query.id;
      if (id === undefined || !ID.test(id))
        return { status: 400, body: { error: "Bad Workout." } };
      await deps.db.remove(userId, id);
      return { status: 200, body: { ok: true } };
    }
    if (request.method !== "PUT")
      return { status: 405, body: { error: "Not allowed." } };
    const c = request.body;
    if (typeof c !== "object" || c === null)
      return { status: 400, body: { error: "Bad Workout." } };
    const { id, name, text, at } = c as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      !ID.test(id) ||
      typeof name !== "string" ||
      name.length > 200 ||
      typeof text !== "string" ||
      text.length > MAX_TEXT_BYTES ||
      typeof at !== "number" ||
      !Number.isFinite(at)
    )
      return { status: 400, body: { error: "Bad Workout." } };
    if (at > request.now + MAX_FUTURE_MS)
      return { status: 422, body: { error: "That time is in the future." } };
    await deps.db.put(userId, { id, name, text, at });
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { error: "The store is unavailable." } };
  }
}
