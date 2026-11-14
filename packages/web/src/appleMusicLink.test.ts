import { AppleMusicError } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { appleMusicErrorFrom, trackFrom } from "./appleMusicLink.js";

describe("reading Apple Music tracks", () => {
  it("prefers the catalog ID and rounds the duration to seconds", () => {
    expect(
      trackFrom({
        id: "i.LIB123",
        attributes: {
          durationInMillis: 201_600,
          playParams: { id: "i.LIB123", catalogId: "1440857781" },
        },
      }),
    ).toEqual({ id: "1440857781", durationSeconds: 202 });
    expect(
      trackFrom({
        id: "1440857781",
        attributes: { durationInMillis: 180_000 },
      }),
    ).toEqual({ id: "1440857781", durationSeconds: 180 });
  });

  it("skips rows without an ID or a playable duration", () => {
    for (const row of [
      null,
      { attributes: { durationInMillis: 1000 } },
      { id: "x" },
      { id: "x", attributes: { durationInMillis: 0 } },
    ])
      expect(trackFrom(row)).toBeNull();
  });
});

describe("mapping MusicKit errors", () => {
  it("names a missing subscription, a rejected sign-in and anything else", () => {
    expect(appleMusicErrorFrom({ errorCode: "SUBSCRIPTION_ERROR" }).kind).toBe(
      "no-subscription",
    );
    for (const e of [
      { errorCode: "UNAUTHORIZED_ERROR" },
      { errorCode: "AUTHORIZATION_ERROR" },
      { status: 401 },
      { name: "HTTP 403" },
    ])
      expect(appleMusicErrorFrom(e).kind).toBe("rejected");
    expect(appleMusicErrorFrom(new Error("network down")).kind).toBe(
      "unavailable",
    );
    expect(appleMusicErrorFrom("odd").kind).toBe("unavailable");
    const known = new AppleMusicError("not-configured");
    expect(appleMusicErrorFrom(known)).toBe(known);
  });
});
