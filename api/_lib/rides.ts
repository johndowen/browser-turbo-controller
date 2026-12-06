import type { Reply } from "./workouts.js";

export const ORPHAN_GRACE_MS = 60 * 60 * 1000;
export const MAX_RIDE_LINES = 200_000;
const _ID = /^[A-Za-z0-9_-]{1,100}$/;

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

const _refused = { status: 401, body: { error: "Sign in required." } };
const _pointerFor = (userId: string, id: string) =>
  `rides/${encodeURIComponent(userId)}/${id}.json.gz`;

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
