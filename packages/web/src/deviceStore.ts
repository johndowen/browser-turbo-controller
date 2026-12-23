import type { DeviceStore } from "@turbo/core";
import { openWithRetry } from "./storage.js";

const STORE = "entries";
const DB_NAME = "browser-turbo-controller-device-store";

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const openDb = (name: string): Promise<IDBDatabase> => {
  const req = indexedDB.open(name, 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore(STORE);
  };
  return request(req);
};

export async function indexedDbDeviceStore<T>(
  dbName: string = DB_NAME,
  area?: string,
): Promise<DeviceStore<T>> {
  const name = area ? `${dbName}@${area}` : dbName;
  const db = await openWithRetry(() => openDb(name));
  const read = async <V>(key: string, empty: V): Promise<V> => {
    const found: V | undefined = await request(
      db.transaction(STORE).objectStore(STORE).get(key),
    );
    return found ?? empty;
  };
  const write = (key: string, value: unknown): Promise<void> =>
    new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  return {
    load: (kind) => read<readonly T[]>(`records:${kind}`, []),
    save: (kind, records) => write(`records:${kind}`, records),
    outbox: {
      load: (key) => read(`outbox:${key}`, []),
      save: (key, entries) => write(`outbox:${key}`, entries),
    },
    confirmed: {
      load: (kind) => read(`confirmed:${kind}`, {}),
      save: (kind, snapshot) => write(`confirmed:${kind}`, snapshot),
    },
  };
}
