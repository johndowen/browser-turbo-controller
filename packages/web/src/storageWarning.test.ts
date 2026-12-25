import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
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
const refused = {
  persisted: async () => false,
  persist: async () => false,
  estimate: async () => ({ quota: 1e12 }),
};

describe("1393-S1 no text tells the Rider to download or that Rides vanish", () => {
  it("1393-S1 no source text says download your Rides, vanish or deleted Rides can return", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
          files.push(p);
      }
    };
    walk(__dirname);
    for (const f of files) {
      const text = readFileSync(f, "utf8").toLowerCase();
      for (const bad of [
        "download your rides",
        "vanish",
        "deleted rides can return",
      ])
        expect(text, `${f} contains ${bad}`).not.toContain(bad);
    }
    expect(STORAGE_WARNING_MESSAGE).not.toContain("Download");
  });
});

describe("1393-S2 storage message for Rides waiting to upload", () => {
  it("1393-S2 refused persistence with a waiting Ride says they are kept only on this browser", async () => {
    const text = await storageWarning({
      storage: refused,
      waiting: ["a"],
      memory: memory(),
    });
    expect(text).toBe(STORAGE_WARNING_MESSAGE);
    expect(text).toContain("only on this browser");
    expect(text).toContain("press Try again");
    expect(text).not.toMatch(/download/i);
  });

  it("1393-S2 a throwing storage API counts as refused", async () => {
    const boom = async () => {
      throw new Error("no");
    };
    expect(
      await storageWarning({
        storage: { persisted: boom, persist: boom },
        waiting: ["a"],
        memory: memory(),
      }),
    ).toBe(STORAGE_WARNING_MESSAGE);
  });

  it("1393-S2 private mode quota with a waiting Ride shows the message", async () => {
    expect(
      await storageWarning({
        storage: {
          persisted: async () => true,
          estimate: async () => ({ quota: 10 * 1024 * 1024 }),
        },
        waiting: ["a"],
        memory: memory(),
      }),
    ).toBe(STORAGE_WARNING_MESSAGE);
  });

  it("1393-S2 (a) the same waiting set shows nothing the second time", async () => {
    const env = { storage: refused, waiting: ["a", "b"], memory: memory() };
    expect(await storageWarning(env)).not.toBeNull();
    expect(await storageWarning(env)).toBeNull();
  });

  it("1393-S2 (b) a Ride not yet warned about shows the message again", async () => {
    const mem = memory();
    await storageWarning({ storage: refused, waiting: ["a"], memory: mem });
    expect(
      await storageWarning({
        storage: refused,
        waiting: ["a", "b"],
        memory: mem,
      }),
    ).toBe(STORAGE_WARNING_MESSAGE);
  });

  it("1393-S2 (c) with every Ride uploaded there is no message", async () => {
    expect(
      await storageWarning({ storage: refused, waiting: [], memory: memory() }),
    ).toBeNull();
  });

  it("1393-S2 (d) the message shows when the browser cannot remember it", async () => {
    const boom = () => {
      throw new Error("denied");
    };
    expect(
      await storageWarning({
        storage: refused,
        waiting: ["a"],
        memory: { getItem: boom, setItem: boom },
      }),
    ).toBe(STORAGE_WARNING_MESSAGE);
  });

  it("1393-S2 (e) with no Ride waiting nothing shows in private mode", async () => {
    expect(
      await storageWarning({
        storage: {
          persisted: async () => false,
          persist: async () => false,
          estimate: async () => ({ quota: 1024 }),
        },
        waiting: [],
        memory: memory(),
      }),
    ).toBeNull();
  });

  it("1393-S2 (f) a browser that keeps storage, or has no storage API, shows nothing", async () => {
    expect(
      await storageWarning({
        storage: {
          persisted: async () => true,
          estimate: async () => ({ quota: 1e12 }),
        },
        waiting: ["a"],
        memory: memory(),
      }),
    ).toBeNull();
    expect(
      await storageWarning({ waiting: ["a"], memory: memory() }),
    ).toBeNull();
  });
});

it("1950-S3 the storage warning says when the waiting Rides are sent", async () => {
  expect(
    await storageWarning({
      storage: { persisted: async () => false, persist: async () => false },
      waiting: ["a"],
      memory: memory(),
    }),
  ).toBe(
    "Rides waiting to upload are kept only on this browser until they upload. They are sent when you open or refresh the app, or press Try again.",
  );
});
