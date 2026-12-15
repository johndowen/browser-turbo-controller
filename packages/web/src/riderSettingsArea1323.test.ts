import { beforeEach, describe, expect, it, vi } from "vitest";
import { rememberAccountId } from "./accountIdentity.js";
import { areaFor } from "./browserOwner.js";
import { readCoachLog, writeCoachLog } from "./coachLog.js";
import { readCoach, saveCoach } from "./coachSettings.js";
import { readGoal, type SavedGoal, writeGoal } from "./ftpGoal.js";
import { loadGenre, saveGenre, storedGenre } from "./spotifyLink.js";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

const goal: SavedGoal = { targetFtp: 250, weeks: 8, outline: [] };
const entry = {
  seconds: 5,
  text: "go",
  tone: null,
  kind: "praise",
  voice: "built-in",
  clip: "played",
} as const;
const DEFAULT = { on: false, volume: 1 };

const saveAll = (g: SavedGoal, volume: number, genre: "rock" | "pop") => {
  writeGoal(g);
  saveCoach({ ...readCoach(), on: true, volume });
  writeCoachLog("r1", [entry]);
  saveGenre(genre);
};

describe("1323-S1 settings follow the signed-in account", () => {
  it("1323-S1 B sees none of A's values and A gets them back", () => {
    rememberAccountId("A");
    areaFor("A");
    store.set("theme", "dark");
    saveAll(goal, 0.4, "rock");
    rememberAccountId("B");
    expect(readGoal()).toBeNull();
    expect(readCoach()).toMatchObject(DEFAULT);
    expect(readCoachLog("r1")).toEqual([]);
    expect(storedGenre()).toBeUndefined();
    expect(loadGenre()).toBe("off");
    expect(store.get("theme")).toBe("dark");
    rememberAccountId("A");
    expect(readGoal()).toEqual(goal);
    expect(readCoach()).toMatchObject({ on: true, volume: 0.4 });
    expect(readCoachLog("r1")).toEqual([entry]);
    expect(loadGenre()).toBe("rock");
    expect(store.get("theme")).toBe("dark");
  });
});

describe("1323-S2 owner keeps bare keys, others get their area", () => {
  it("1323-S2 B's values live under B's area, bare keys unchanged", () => {
    store.set("turbo.ftpGoal", JSON.stringify(goal));
    store.set("turbo-coach", JSON.stringify({ on: true, volume: 0.3 }));
    store.set("music-genre", JSON.stringify("rock"));
    rememberAccountId("A");
    expect(areaFor("A")).toBeUndefined();
    const bare = new Map(store);
    rememberAccountId("B");
    const area = areaFor("B");
    expect(area).toBe("B");
    saveAll({ ...goal, targetFtp: 300 }, 0.9, "pop");
    for (const k of ["turbo.ftpGoal", "turbo-coach", "music-genre"])
      expect(store.get(k)).toBe(bare.get(k));
    for (const k of [
      "turbo.ftpGoal",
      "turbo-coach",
      "turbo-coach-log",
      "music-genre",
    ])
      expect(store.has(`${k}@${area}`)).toBe(true);
    expect(store.has("turbo-coach-log")).toBe(false);
    rememberAccountId("A");
    expect(readGoal()?.targetFtp).toBe(250);
  });
});
