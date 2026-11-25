import { gunzipSync, gzipSync } from "node:zlib";
import type { Auth } from "./auth.js";
import { MAX_FUTURE_MS, type Reply } from "./workouts.js";

export const ORPHAN_GRACE_MS = 60 * 60 * 1000;
export const MAX_RIDE_LINES = 200_000;
const ID = /^[A-Za-z0-9_-]{1,100}$/;

export interface RideRow {
  readonly id: string;
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly load: number | null;
  readonly source: string;
  readonly name: string;
  readonly pointer: string;
}
export interface RidesDb {
  listRides(userId: string): Promise<RideRow[]>;
  getRide(userId: string, id: string): Promise<RideRow | null>;
  insertRide(userId: string, row: RideRow): Promise<void>;
  deleteRide(userId: string, id: string): Promise<void>;
  markDeleted(userId: string, id: string, at: number): Promise<void>;
  listDeleted(userId: string): Promise<string[]>;
  allPointers(): Promise<string[]>;
}
export interface RideBlobs {
  put(pathname: string, data: Uint8Array): Promise<void>;
  get(pathname: string): Promise<Uint8Array | null>;
  list(): Promise<{ pathname: string; uploadedAt: number }[]>;
  remove(pathnames: string[]): Promise<void>;
}

const refused = { status: 401, body: { error: "Sign in required." } };
const pointerFor = (userId: string, id: string) =>
  `rides/${encodeURIComponent(userId)}/${id}.json.gz`;

export async function handleRides(
  request: {
    method: string;
    authorization: string | undefined;
    query: { id?: string };
    body: unknown;
    now: number;
  },
  deps: { auth: Auth; db: RidesDb; blobs: RideBlobs },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  const { userId } = identity;
  try {
    if (request.method === "GET") {
      if (request.query.id === undefined) {
        const deleted = await deps.db.listDeleted(userId);
        const rides = (await deps.db.listRides(userId)).filter(
          (r) => !deleted.includes(r.id),
        );
        return {
          status: 200,
          body: { rides: rides.map(({ pointer: _, ...r }) => r), deleted },
        };
      }
      if ((await deps.db.listDeleted(userId)).includes(request.query.id))
        return { status: 404, body: { error: "No such Ride." } };
      const row = await deps.db.getRide(userId, request.query.id);
      const file = row && (await deps.blobs.get(row.pointer));
      if (!file) return { status: 404, body: { error: "No such Ride." } };
      return {
        status: 200,
        body: { lines: JSON.parse(gunzipSync(file).toString("utf8")) },
      };
    }
    if (request.method === "DELETE") {
      const target = request.query.id;
      if (target === undefined || !ID.test(target))
        return { status: 400, body: { error: "Bad Ride." } };
      await deps.db.markDeleted(userId, target, request.now);
      const row = await deps.db.getRide(userId, target);
      if (row) await deps.blobs.remove([row.pointer]);
      await deps.db.deleteRide(userId, target);
      return { status: 200, body: { ok: true } };
    }
    if (request.method !== "PUT")
      return { status: 405, body: { error: "Not allowed." } };
    const c = request.body;
    if (typeof c !== "object" || c === null)
      return { status: 400, body: { error: "Bad Ride." } };
    const { id, startedAt, durationSeconds, load, source, name, lines } =
      c as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      !ID.test(id) ||
      typeof startedAt !== "number" ||
      !Number.isFinite(startedAt) ||
      typeof durationSeconds !== "number" ||
      !Number.isFinite(durationSeconds) ||
      (load !== null && (typeof load !== "number" || !Number.isFinite(load))) ||
      typeof source !== "string" ||
      source.length > 40 ||
      typeof name !== "string" ||
      name.length > 200 ||
      !Array.isArray(lines) ||
      lines.length > MAX_RIDE_LINES ||
      !lines.every((l) => typeof l === "string")
    )
      return { status: 400, body: { error: "Bad Ride." } };
    if (startedAt > request.now + MAX_FUTURE_MS)
      return { status: 422, body: { error: "That time is in the future." } };
    if (
      (await deps.db.getRide(userId, id)) ||
      (await deps.db.listDeleted(userId)).includes(id)
    )
      return { status: 200, body: { ok: true } };
    const pointer = pointerFor(userId, id);
    await deps.blobs.put(pointer, gzipSync(JSON.stringify(lines)));
    await deps.db.insertRide(userId, {
      id,
      startedAt,
      durationSeconds,
      load,
      source,
      name,
      pointer,
    });
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { error: "The store is unavailable." } };
  }
}

export async function handlePurgeRideFiles(
  request: { authorization: string | undefined; now: number },
  deps: { db: RidesDb; blobs: RideBlobs; secret: string },
): Promise<Reply> {
  if (request.authorization !== `Bearer ${deps.secret}`)
    return { status: 401, body: { error: "Not allowed." } };
  try {
    const pointers = new Set(await deps.db.allPointers());
    const orphans = (await deps.blobs.list())
      .filter(
        (b) =>
          !pointers.has(b.pathname) &&
          b.uploadedAt < request.now - ORPHAN_GRACE_MS,
      )
      .map((b) => b.pathname);
    if (orphans.length > 0) await deps.blobs.remove(orphans);
    return { status: 200, body: { removed: orphans.length } };
  } catch {
    return { status: 503, body: { error: "The store is unavailable." } };
  }
}
