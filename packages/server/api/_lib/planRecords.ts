import type { Auth } from "./auth.js";
import { sendPlanChange } from "./intervalsCalendar.js";
import type { SettingsDb } from "./settings.js";
import type { TokenCrypto } from "./tokenCrypto.js";
import { MAX_FUTURE_MS, MAX_TEXT_BYTES, type Reply } from "./workouts.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface PlanSent {
  readonly ok: boolean;
  readonly at: number;
}
export interface PlanRecordRow {
  readonly date: string;
  readonly name: string;
  readonly text: string;
  readonly load: number | null;
  readonly at: number;
  readonly createdWith?: string | null;
  readonly planName?: string | null;
  readonly sent?: PlanSent | null;
}
export interface PlanRecordsDb {
  list(userId: string): Promise<PlanRecordRow[]>;
  put(userId: string, row: PlanRecordRow): Promise<void>;
  remove(userId: string, date: string): Promise<void>;
  markSent?(
    userId: string,
    dates: readonly string[],
    sent: PlanSent,
  ): Promise<void>;
}
export interface PlanRestDb {
  planRest(
    userId: string,
    date: string,
    from: string,
    skip: readonly string[],
  ): Promise<{ name: string; days: number } | null>;
  removePlanRest(
    userId: string,
    date: string,
    from: string,
    skip: readonly string[],
  ): Promise<readonly string[]>;
}
export interface PlanRidesDb {
  listRange(
    userId: string,
    from: number,
    to: number,
  ): Promise<readonly { startedAt: number; deleted?: boolean }[]>;
}

const refused = { status: 401, body: { error: "Sign in required." } };

export async function handlePlanRecords(
  request: {
    method: string;
    authorization: string | undefined;
    query: { id?: string; plan?: string };
    body: unknown;
    now: number;
  },
  deps: {
    auth: Auth;
    db: PlanRecordsDb & Partial<PlanRestDb>;
    rides?: PlanRidesDb;
    settings?: Pick<SettingsDb, "allSettings">;
    crypto?: TokenCrypto;
    fetch?: typeof fetch;
    later?: (p: Promise<unknown>) => void;
  },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  const { userId } = identity;
  const today = new Date(request.now).toISOString().slice(0, 10);
  const send = async (
    put: { date: string; name: string; text: string }[],
    remove: string[],
  ) => {
    const { settings, fetch: f, later } = deps;
    if (!settings || !f || !later) return;
    try {
      const dayStart = Date.parse(`${today}T00:00:00Z`);
      const ridden =
        deps.rides &&
        (put.some((p) => p.date === today) || remove.includes(today))
          ? (
              await deps.rides.listRange(
                userId,
                dayStart,
                dayStart + 86_400_000,
              )
            ).some((r) => !r.deleted)
          : false;
      const keep = (d: string) => d >= today && !(ridden && d === today);
      later(
        sendPlanChange(
          {
            settings,
            crypto: deps.crypto,
            fetch: f,
            now: request.now,
            userId,
            plans: deps.db,
          },
          {
            put: put.filter((p) => keep(p.date)),
            remove: remove.filter(keep),
          },
        ),
      );
    } catch {
      return;
    }
  };
  try {
    const plan = request.query.plan;
    if (
      plan !== undefined &&
      (request.method === "GET" || request.method === "DELETE")
    ) {
      if (!DATE.test(plan))
        return { status: 400, body: { error: "Bad Plan." } };
      const dayStart = Date.parse(`${today}T00:00:00Z`);
      const ridden = deps.rides
        ? await deps.rides.listRange(userId, dayStart, dayStart + 86_400_000)
        : [];
      const skip = ridden.some((r) => !r.deleted) ? [today] : [];
      if (request.method === "DELETE") {
        const gone = await deps.db.removePlanRest?.(userId, plan, today, skip);
        const removed = gone?.length ?? 0;
        if (gone) await send([], [...gone]);
        return { status: 200, body: { ok: true, removed } };
      }
      const found = await deps.db.planRest?.(userId, plan, today, skip);
      return found
        ? { status: 200, body: { plan: found } }
        : { status: 404, body: { error: "No plan on that day." } };
    }
    if (request.method === "GET")
      return { status: 200, body: { plans: await deps.db.list(userId) } };
    if (request.method === "DELETE") {
      const id = request.query.id;
      if (id === undefined || !DATE.test(id))
        return { status: 400, body: { error: "Bad Plan." } };
      await deps.db.remove(userId, id);
      await send([], [id]);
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
    await send([{ date, name, text }], []);
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { error: "The store is unavailable." } };
  }
}
