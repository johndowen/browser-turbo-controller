import { describe, expect, it } from "vitest";
import {
  STORAGE_WARNING_MESSAGE,
  type StorageWarningEnv,
  storageWarning,
} from "./storageWarning.js";

const memory = (): StorageWarningEnv["memory"] => {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
};

describe("storage warning", () => {
  it("says nothing when the browser keeps storage", async () => {
    const env = {
      storage: {
        persisted: async () => true,
        estimate: async () => ({ quota: 1e12 }),
      },
      memory: memory(),
    };
    expect(await storageWarning(env)).toBeNull();
  });

  it("warns plainly when the request for persistent storage is refused", async () => {
    const env = {
      storage: {
        persisted: async () => false,
        persist: async () => false,
        estimate: async () => ({ quota: 1e12 }),
      },
      memory: memory(),
    };
    const text = await storageWarning(env);
    expect(text).toBe(STORAGE_WARNING_MESSAGE);
    expect(text).toMatch(/Rides/);
  });

  it("warns in private mode, where the quota is tiny", async () => {
    const env = {
      storage: {
        persisted: async () => true,
        estimate: async () => ({ quota: 10 * 1024 * 1024 }),
      },
      memory: memory(),
    };
    expect(await storageWarning(env)).toBe(STORAGE_WARNING_MESSAGE);
  });

  it("warns only once", async () => {
    const env = {
      storage: { persisted: async () => false, persist: async () => false },
      memory: memory(),
    };
    expect(await storageWarning(env)).not.toBeNull();
    expect(await storageWarning(env)).toBeNull();
  });

  it("warns when the browser refuses even to remember the warning", async () => {
    const env = {
      storage: { persisted: async () => false, persist: async () => false },
      memory: {
        getItem: () => {
          throw new Error("denied");
        },
        setItem: () => {
          throw new Error("denied");
        },
      },
    };
    expect(await storageWarning(env)).toBe(STORAGE_WARNING_MESSAGE);
  });

  it("says nothing when the browser has no storage API", async () => {
    expect(await storageWarning({ memory: memory() })).toBeNull();
  });
});
