import type { RideSummary } from "@turbo/core";
import { describe, expect, it, vi } from "vitest";
import { rideActionsFor } from "./rideActions.js";

const EMPTY: RideSummary = {
  id: "",
  name: "",
  startedAt: 0,
  durationSeconds: 0,
  load: null,
  plannedLoad: null,
  outdoor: false,
  loadSource: "none",
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};
const ride = (id: string): RideSummary => ({ ...EMPTY, id, name: "Ride" });
const indoor = ride("r1");
const outdoor = ride("outdoor:1");
const base = {
  isUploaded: false,
  upload: undefined,
  open: vi.fn(),
  download: vi.fn(),
  startUpload: vi.fn(),
};
const labels = (r: RideSummary, over = {}) =>
  rideActionsFor(r, { ...base, ...over }).actions.map((a) => a.label);

describe("shared Ride actions", () => {
  it("offers Open first, then Download, Upload and Strava for an indoor Ride", () => {
    expect(labels(indoor)).toEqual([
      "Open",
      "Download .fit",
      "Upload to intervals.icu",
      "Strava upload page",
    ]);
  });
  it("shows Uploaded, busy and Retry Upload states", () => {
    expect(labels(indoor, { isUploaded: true })).toContain("Uploaded");
    const busy = rideActionsFor(indoor, { ...base, upload: "busy" }).actions;
    expect(busy.find((a) => a.key === "upload")).toMatchObject({
      disabled: true,
    });
    const failed = { text: "no", failed: true };
    const r = rideActionsFor(indoor, { ...base, upload: failed });
    expect(r.actions.map((a) => a.label)).toContain("Retry Upload");
    expect(r.message).toEqual(failed);
  });
  it("gives an outdoor Ride only Open", () => {
    expect(labels(outdoor)).toEqual(["Open"]);
  });
});

describe("2064 Ride today", () => {
  const today = { run: vi.fn(), busy: false, failed: false };
  it("2064-S1 Ride today sits after Open for an account Ride, not a Ride only on the device's outdoor import", () => {
    expect(labels(indoor, { rideToday: today })).toEqual([
      "Open",
      "Ride today",
      "Download .fit",
      "Upload to intervals.icu",
      "Strava upload page",
    ]);
    expect(labels(outdoor, { rideToday: today })).toEqual(["Open"]);
    expect(
      labels({ ...ride("imp_1"), outdoor: true }, { rideToday: today }),
    ).toContain("Ride today");
  });
});
