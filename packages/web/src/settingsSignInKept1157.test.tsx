import { onlineManager } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import { NEEDS_CONNECTION, rideSettings } from "./accountSettings.js";

afterEach(() => onlineManager.setOnline(true));

it("1157-S2 the account settings module keeps its offline note and Ride fallback", () => {
  expect(NEEDS_CONNECTION).toBe("Needs a connection to save");
  expect(
    rideSettings(
      {
        ftp: 200,
        wPrime: 20,
        riderWeight: 75,
        thresholdHeartRate: null,
      } as never,
      { ftp: 287 },
    ).ftp,
  ).toBe(287);
});
