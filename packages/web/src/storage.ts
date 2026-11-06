import type { LibraryStore, Profile, StoredWorkout } from "@turbo/core";

const DB_NAME = "browser-turbo-controller";
const DB_VERSION = 1;
const WORKOUTS = "workouts";
const PROFILE = "profile";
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
    if (!db.objectStoreNames.contains(WORKOUTS)) db.createObjectStore(WORKOUTS, { keyPath: "id" });
    if (!db.objectStoreNames.contains(PROFILE)) db.createObjectStore(PROFILE);
  };
  return request(req);
}

/** Resolves once the write is committed, so a reload always sees it. */
function write(db: IDBDatabase, store: string, action: (s: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    action(tx.objectStore(store));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** The Workout Library and profile kept in IndexedDB, local to this browser. */
export async function indexedDbLibraryStore(): Promise<LibraryStore> {
  const db = await openDatabase();
  return {
    listWorkouts: () => request(db.transaction(WORKOUTS).objectStore(WORKOUTS).getAll() as IDBRequest<StoredWorkout[]>),
    putWorkout: (workout) => write(db, WORKOUTS, (s) => s.put(workout)),
    deleteWorkout: (id) => write(db, WORKOUTS, (s) => s.delete(id)),
    getProfile: async () =>
      ((await request(db.transaction(PROFILE).objectStore(PROFILE).get(PROFILE_KEY))) as Profile | undefined) ?? null,
    putProfile: (profile) => write(db, PROFILE, (s) => s.put(profile, PROFILE_KEY)),
  };
}

/** Asks the browser not to evict local data. A refusal is not an error. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/** Offers text to the Rider as a downloaded file. */
export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
