import {
  memoryRideFileStore,
  type RideSummary,
  remainingCopiesNote,
} from "@turbo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteRideWithApproval } from "./deleteRide.js";
import { rideActionsFor } from "./rideActions.js";
import { rideCommandsFrom } from "./waitingRides.js";

const summary = (id: string): RideSummary => ({
  id,
  name: `Ride ${id}`,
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
});
const base = {
  isUploaded: false,
  upload: undefined,
  open: vi.fn(),
  download: vi.fn(),
  startUpload: vi.fn(),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

const stub = (answer: boolean) => {
  const data = new Map<string, string>();
  vi.stubGlobal("window", { confirm: () => answer });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });
};

const seeded = () => {
  const store = memoryRideFileStore();
  store.file("a").append("{}");
  store.file("b").append("{}");
  return store;
};

describe("deleting a Ride with approval", () => {
  it("removes only the approved Ride", async () => {
    stub(true);
    const store = seeded();
    const note = await deleteRideWithApproval(
      summary("a"),
      rideCommandsFrom(store).deleteRide,
      false,
    );
    expect(note).not.toBeNull();
    expect(await store.ids()).toEqual(["b"]);
  });
  it("leaves the Ride untouched on Cancel", async () => {
    stub(false);
    const store = seeded();
    expect(
      await deleteRideWithApproval(
        summary("a"),
        rideCommandsFrom(store).deleteRide,
        false,
      ),
    ).toBeNull();
    expect(await store.ids()).toEqual(["a", "b"]);
  });
});

describe("Delete… in the Calendar Ride menu", () => {
  it("is the last action, set apart as danger, for indoor and outdoor Rides", () => {
    for (const id of ["r1", "outdoor:1"]) {
      const remove = vi.fn();
      const { actions } = rideActionsFor(summary(id), { ...base, remove });
      const last = actions[actions.length - 1];
      expect(last).toMatchObject({
        key: "delete",
        label: "Delete…",
        apart: true,
      });
      if (last?.kind === "button") last.run();
      expect(remove).toHaveBeenCalledOnce();
    }
  });
  it("is absent when no delete is given", () => {
    expect(
      rideActionsFor(summary("r1"), base).actions.map((a) => a.key),
    ).not.toContain("delete");
  });
});

it("1464-S4 deleteRideWithApproval calls the delete callback once on confirm and never on cancel", async () => {
  const deleteRide = vi.fn(async () => undefined);
  stub(true);
  expect(await deleteRideWithApproval(summary("a"), deleteRide, false)).toBe(
    remainingCopiesNote(false),
  );
  expect(deleteRide.mock.calls).toEqual([["a"]]);
  deleteRide.mockClear();
  stub(false);
  expect(
    await deleteRideWithApproval(summary("a"), deleteRide, false),
  ).toBeNull();
  expect(deleteRide).toHaveBeenCalledTimes(0);
});
