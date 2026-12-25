import {
  dehydrate,
  hydrate,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import {
  type PersistedClient,
  type Persister,
  persistQueryClientRestore,
} from "@tanstack/react-query-persist-client";

export const ANSWER_DB = "browser-turbo-controller-answers";
export const answerDbName = (area: string): string => `${ANSWER_DB}@${area}`;
const STORE = "answers";
const KEY = "last";
export const ANSWER_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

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

let activeDb = ANSWER_DB;
export const switchAnswerDb = (dbName: string): void => {
  activeDb = dbName;
};
export function followingAnswerPersister(): Persister {
  return {
    persistClient: (c) => answerPersister(activeDb).persistClient(c),
    restoreClient: () => answerPersister(activeDb).restoreClient(),
    removeClient: () => answerPersister(activeDb).removeClient(),
  };
}

export function answerPersister(dbName: string = ANSWER_DB): Persister {
  return {
    persistClient: async (client) => {
      const db = await openDb(dbName);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(client, KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    restoreClient: async () => {
      const db = await openDb(dbName);
      const found: PersistedClient | undefined = await request(
        db.transaction(STORE).objectStore(STORE).get(KEY),
      );
      db.close();
      return found && Date.now() - found.timestamp > ANSWER_MAX_AGE
        ? keepOnlySettings(found)
        : found;
    },
    removeClient: async () => {
      const db = await openDb(dbName);
      await request(
        db.transaction(STORE, "readwrite").objectStore(STORE).delete(KEY),
      );
      db.close();
    },
  };
}

const SETTINGS_HASH = JSON.stringify(["settings"]);

const withQueries = (
  saved: PersistedClient,
  keep: (query: PersistedClient["clientState"]["queries"][number]) => boolean,
): PersistedClient => ({
  ...saved,
  clientState: {
    ...saved.clientState,
    queries: saved.clientState.queries.filter(keep),
  },
});

const isSettings = (q: { queryHash: string }) => q.queryHash === SETTINGS_HASH;

const keepOnlySettings = (saved: PersistedClient): PersistedClient =>
  withQueries(saved, isSettings);

export async function forgetAccountSettings(
  client: QueryClient,
  dbName: string = ANSWER_DB,
): Promise<void> {
  client.removeQueries({ queryKey: ["settings"] });
  const persister = answerPersister(dbName);
  const saved = await persister.restoreClient();
  if (!saved) return;
  await persister.persistClient(withQueries(saved, (q) => !isSettings(q)));
}

export const persistedAnswers = (client: QueryClient): PersistedClient => ({
  timestamp: Date.now(),
  buster: "",
  clientState: dehydrate(client),
});

export async function restoreAnswers(
  client: QueryClient,
  dbName: string = ANSWER_DB,
): Promise<void> {
  await persistQueryClientRestore({
    queryClient: client,
    persister: answerPersister(dbName),
    maxAge: Infinity,
  });
}

export async function changeAnswerArea(
  client: QueryClient,
  area: string,
): Promise<void> {
  for (const q of client.getQueryCache().getAll())
    Object.assign(q.state, { data: undefined });
  client.clear();
  await restoreAnswers(client, answerDbName(area));
}

export async function openAnswerDb(
  client: QueryClient,
  dbName: string,
): Promise<void> {
  const saved = await answerPersister(dbName).restoreClient();
  switchAnswerDb(dbName);
  for (const q of client.getQueryCache().getAll())
    Object.assign(q.state, { data: undefined });
  client.clear();
  if (saved) hydrate(client, saved.clientState);
}

const freeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null) {
    for (const v of Object.values(value)) freeze(v);
    Object.freeze(value);
  }
  return value;
};

export async function readAnswer(
  dbName: string,
  queryKey: QueryKey,
): Promise<unknown> {
  const saved = await answerPersister(dbName).restoreClient();
  const hash = JSON.stringify(queryKey);
  const found = saved?.clientState.queries.find((q) => q.queryHash === hash);
  return freeze(found?.state.data);
}

const pad = (n: number) => String(n).padStart(2, "0");

export function offlineNote(updatedAt: number, online: boolean): string | null {
  if (online || updatedAt === 0) return null;
  const d = new Date(updatedAt);
  return `Offline, showing data from ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
