const SHOWN_KEY = "turbo.storageWarningShown";

export const STORAGE_WARNING_MESSAGE =
  "Rides waiting to upload are kept only on this browser until they upload. They are sent when you open or refresh the app, or press Try again.";

export interface StorageWarningEnv {
  storage?: {
    persisted?: () => Promise<boolean>;
    persist?: () => Promise<boolean>;
    estimate?: () => Promise<{ quota?: number }>;
  };
  waiting: readonly string[];
  memory: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
}

const PRIVATE_QUOTA_BYTES = 120 * 1024 * 1024;

async function browserWillNotKeep(
  storage: NonNullable<StorageWarningEnv["storage"]>,
): Promise<boolean> {
  try {
    if (await storage.persisted?.()) return false;
    if (await storage.persist?.()) return false;
    return true;
  } catch {
    return true;
  }
}

async function privateMode(
  storage: NonNullable<StorageWarningEnv["storage"]>,
): Promise<boolean> {
  try {
    const quota = (await storage.estimate?.())?.quota;
    return typeof quota === "number" && quota < PRIVATE_QUOTA_BYTES;
  } catch {
    return false;
  }
}

const readWarned = (env: StorageWarningEnv): Set<string> => {
  try {
    const parsed: unknown = JSON.parse(env.memory.getItem(SHOWN_KEY) ?? "[]");
    return new Set(
      Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === "string")
        : [],
    );
  } catch {
    return new Set();
  }
};

const rememberWarned = (env: StorageWarningEnv, ids: string[]): void => {
  try {
    env.memory.setItem(SHOWN_KEY, JSON.stringify(ids));
  } catch {
    return;
  }
};

export async function storageWarning(
  env: StorageWarningEnv,
): Promise<string | null> {
  const storage = env.storage;
  if (!storage || env.waiting.length === 0) return null;
  if (!(await browserWillNotKeep(storage)) && !(await privateMode(storage)))
    return null;
  const warned = readWarned(env);
  if (env.waiting.every((id) => warned.has(id))) return null;
  rememberWarned(env, [...new Set([...warned, ...env.waiting])]);
  return STORAGE_WARNING_MESSAGE;
}
