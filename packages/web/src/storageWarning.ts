const SHOWN_KEY = "turbo.storageWarningShown";

export const STORAGE_WARNING_MESSAGE =
  "This browser may not keep your data. It is in private mode, a throwaway profile, or it will not promise to keep this app's storage. Rides saved here can disappear when the browser clears its data, and Rides you deleted can come back. Download your Rides from time to time, or sign in so your account keeps a copy.";

export interface StorageWarningEnv {
  storage?: {
    persisted?: () => Promise<boolean>;
    persist?: () => Promise<boolean>;
    estimate?: () => Promise<{ quota?: number }>;
  };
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

export async function storageWarning(
  env: StorageWarningEnv,
): Promise<string | null> {
  const storage = env.storage;
  if (!storage) return null;
  if (!(await browserWillNotKeep(storage)) && !(await privateMode(storage)))
    return null;
  try {
    if (env.memory.getItem(SHOWN_KEY) === "1") return null;
    env.memory.setItem(SHOWN_KEY, "1");
  } catch {
    return STORAGE_WARNING_MESSAGE;
  }
  return STORAGE_WARNING_MESSAGE;
}
