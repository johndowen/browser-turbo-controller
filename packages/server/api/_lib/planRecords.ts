import type { Auth } from "./auth.js";
import { MAX_FUTURE_MS, MAX_TEXT_BYTES, type Reply } from "./workouts.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface PlanRecordRow {
  readonly date: string;
  readonly name: string;
  readonly text: string;
  readonly load: number | null;
  readonly at: number;
  readonly createdWith?: string | null;
}
export interface PlanRecordsDb {
  list(userId: string): Promise<PlanRecordRow[]>;
  put(userId: string, row: PlanRecordRow): Promise<void>;
  remove(userId: string, date: string): Promise<void>;
}

const refused = { status: 401, body: { error: "Sign in required." } };

export async function handlePlanRecords(
  request: {
    method: string;
    authorization: string | undefined;
    query: { id?: string };
    body: unknown;
    now: number;
  },
  deps: { auth: Auth; db: PlanRecordsDb },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  const { userId } = identity;
  try {
    if (request.method === "GET")
      return { status: 200, body: { plans: await deps.db.list(userId) } };
    if (request.method === "DELETE") {
      const id = request.query.id;
      if (id === undefined || !DATE.test(id))
        return { status: 400, body: { error: "Bad Plan." } };
      await deps.db.remove(userId, id);
      return { status: 200, body: { ok: true } };
    }
    if (request.method !== "PUT")
      return { status: 405, body: { error: "Not allowed." } };
    const c = request.body;
    if (typeof c !== "object" || c === null)
      return { status: 400, body: { error: "Bad Plan." } };
    const { date, name, text, load, at } = c as Record<string, unknown>;
    if (
      typeof date !== "string" ||
      !DATE.test(date) ||
      typeof name !== "string" ||
      name.length > 200 ||
      typeof text !== "string" ||
      text.length > MAX_TEXT_BYTES ||
      (load !== null && (typeof load !== "number" || !Number.isFinite(load))) ||
      typeof at !== "number" ||
      !Number.isFinite(at)
    )
      return { status: 400, body: { error: "Bad Plan." } };
    if (at > request.now + MAX_FUTURE_MS)
      return { status: 422, body: { error: "That time is in the future." } };
    await deps.db.put(userId, { date, name, text, load, at });
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { error: "The store is unavailable." } };
  }
}
