import type {
  IntervalsGet,
  IntervalsPost,
  LibraryStore,
  PlannedWorkout,
  Profile,
  RideFileStore,
  StoredWorkout,
} from "@turbo/core";

const DB_NAME = "browser-turbo-controller";
const DB_VERSION = 3;
const WORKOUTS = "workouts";
const PROFILE = "profile";
const PLANS = "plans";
const RIDE_LINES = "rideLines";
const BY_RIDE = "byRide";
const PROFILE_KEY = "rider";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openDatabase(): Promise<IDBDatabase> {
  const req = indexedDB.open(DB_NAME, DB_VERSION);
  req.onupgradeneeded = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains(WORKOUTS))
      db.createObjectStore(WORKOUTS, { keyPath: "id" });
    if (!db.objectStoreNames.contains(PLANS))
      db.createObjectStore(PLANS, { keyPath: "date" });
    if (!db.objectStoreNames.contains(PROFILE)) db.createObjectStore(PROFILE);
    if (!db.objectStoreNames.contains(RIDE_LINES)) {
      db.createObjectStore(RIDE_LINES, {
        keyPath: ["ride", "seq"],
      }).createIndex(BY_RIDE, "ride");
    }
  };
  return request(req);
}

function write(
  db: IDBDatabase,
  store: string,
  action: (s: IDBObjectStore) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    action(tx.objectStore(store));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

let database: Promise<IDBDatabase> | null = null;
const shared = () => (database ??= openDatabase());

export async function indexedDbLibraryStore(): Promise<LibraryStore> {
  const db = await shared();
  return {
    listWorkouts: () =>
      request(
        db.transaction(WORKOUTS).objectStore(WORKOUTS).getAll() as IDBRequest<
          StoredWorkout[]
        >,
      ),
    putWorkout: (workout) => write(db, WORKOUTS, (s) => s.put(workout)),
    deleteWorkout: (id) => write(db, WORKOUTS, (s) => s.delete(id)),
    getProfile: async () =>
      ((await request(
        db.transaction(PROFILE).objectStore(PROFILE).get(PROFILE_KEY),
      )) as Profile | undefined) ?? null,
    putProfile: (profile) =>
      write(db, PROFILE, (s) => s.put(profile, PROFILE_KEY)),
    clearProfile: () => write(db, PROFILE, (s) => s.delete(PROFILE_KEY)),
    listPlans: () =>
      request(
        db.transaction(PLANS).objectStore(PLANS).getAll() as IDBRequest<
          PlannedWorkout[]
        >,
      ),
    putPlan: (plan) => write(db, PLANS, (s) => s.put(plan)),
    deletePlan: (date) => write(db, PLANS, (s) => s.delete(date)),
  };
}

interface RideLine {
  readonly ride: string;
  readonly seq: number;
  readonly line: string;
}

const linesOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);

export async function indexedDbRideFileStore(
  onWriteError: (error: unknown) => void,
): Promise<RideFileStore> {
  const db = await shared();
  const fail = (e: unknown) => onWriteError(e);
  return {
    async ids() {
      const ids: string[] = [];
      const cursors = db
        .transaction(RIDE_LINES)
        .objectStore(RIDE_LINES)
        .index(BY_RIDE)
        .openKeyCursor(null, "nextunique");
      await new Promise<void>((resolve, reject) => {
        cursors.onerror = () => reject(cursors.error);
        cursors.onsuccess = () => {
          const cursor = cursors.result;
          if (!cursor) return resolve();
          ids.push(cursor.key as string);
          cursor.continue();
        };
      });
      return ids;
    },
    async read(id) {
      const rows = (await request(
        db.transaction(RIDE_LINES).objectStore(RIDE_LINES).getAll(linesOf(id)),
      )) as RideLine[];
      return rows.map((r) => r.line);
    },
    file(id, initial = []) {
      let lines = [...initial];
      let seq = lines.length;
      return {
        append(line) {
          lines.push(line);
          const row: RideLine = { ride: id, seq: seq++, line };
          write(db, RIDE_LINES, (s) => s.put(row)).catch(fail);
        },
        lines: () => lines,
        clear() {
          lines = [];
          seq = 0;
          write(db, RIDE_LINES, (s) => s.delete(linesOf(id))).catch(fail);
        },
      };
    },
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export function downloadFile(
  filename: string,
  data: BlobPart,
  type: string,
): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadText(filename: string, text: string): void {
  downloadFile(filename, text, "text/plain");
}

export const postToIntervals: IntervalsPost = async ({
  url,
  apiKey,
  filename,
  body,
}) => {
  const form = new FormData();
  form.append(
    "file",
    new Blob([body], { type: "application/octet-stream" }),
    filename,
  );
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`API_KEY:${apiKey}`)}` },
    body: form,
  });
  return { status: response.status };
};

export const getFromIntervals: IntervalsGet = async ({ url, apiKey }) => {
  const response = await fetch(url, {
    headers: { Authorization: `Basic ${btoa(`API_KEY:${apiKey}`)}` },
  });
  return {
    status: response.status,
    json: () => response.json(),
    bytes: async () => new Uint8Array(await response.arrayBuffer()),
  };
};
