import { isSettingKey, SECRET_SETTINGS } from "@turbo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_SETTINGS, fetchAccountSettings } from "./accountSettings.js";
import { readCoach } from "./coachSettings.js";
import { keepAccountChoices, saveRideChoice } from "./rideChoices.js";
import { loadGenre, storedGenre } from "./spotifyLink.js";

function stubStorage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
}
afterEach(() => vi.unstubAllGlobals());

describe("2027-S1 coach and genre are account settings", () => {
  it("2027-S1 both keys are accepted and neither is secret", async () => {
    for (const k of ["coach", "genre"]) {
      expect(isSettingKey(k)).toBe(true);
      expect(ACCOUNT_SETTINGS.some((a) => a === k)).toBe(true);
      expect(SECRET_SETTINGS.some((a) => a === k)).toBe(false);
    }
    const coach = { on: true, volume: 0.4, style: "aggressive" };
    const fetcher: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          settings: [
            { key: "coach", value: coach, at: 1 },
            { key: "genre", value: "rock", at: 1 },
          ],
        }),
      );
    expect(await fetchAccountSettings(fetcher, "tok")).toEqual({
      coach,
      genre: "rock",
    });
  });
});

describe("2027-S2 the account's choices win on the device", () => {
  it("2027-S2 an empty account keeps the device, then a held one replaces it", () => {
    stubStorage({
      "turbo-coach": '{"on":false,"volume":1,"style":"encouraging"}',
      "music-genre": '"pop"',
    });
    keepAccountChoices({});
    expect(readCoach()).toEqual({ on: false, volume: 1, style: "encouraging" });
    expect(loadGenre()).toBe("pop");
    keepAccountChoices({
      coach: { on: true, volume: 0.4, style: "aggressive" },
      genre: "rock",
    });
    expect(readCoach()).toEqual({ on: true, volume: 0.4, style: "aggressive" });
    expect(loadGenre()).toBe("rock");
  });
});

describe("2027-S3 a Ride choice is kept and sent", () => {
  it("2027-S3 saveRideChoice stores and sends each change", () => {
    stubStorage();
    const sent: unknown[] = [];
    const send = (c: unknown) => void sent.push(c);
    const coach = { on: true, volume: 0.6, style: "encouraging" } as const;
    saveRideChoice({ key: "coach", value: coach }, send);
    saveRideChoice({ key: "genre", value: "off" }, send);
    expect(readCoach()).toEqual(coach);
    expect(storedGenre()).toBe("off");
    expect(sent).toEqual([
      { key: "coach", value: coach },
      { key: "genre", value: "off" },
    ]);
  });
});
