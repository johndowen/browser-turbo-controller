import { expect, it } from "vitest";
import { ServerNotFoundError } from "./dataEngine.js";
import { rideServerAdapter } from "./rideServerAdapter.js";
import { fakeRideServer } from "./rideSync.js";

const ride = {
  id: "r1",
  startedAt: 1000,
  durationSeconds: 60,
  load: null,
  source: "recorded",
  name: "Morning",
  lines: ["a", "b"],
};

it("the adapter over the fake server pushes, pulls and deletes a Ride", async () => {
  const adapter = rideServerAdapter(fakeRideServer());
  await adapter.push("rides", [ride]);
  expect(await adapter.pull("rides")).toEqual([ride]);
  await adapter.delete?.("rides", "r1");
  expect(await adapter.pull("rides")).toEqual([]);
  await expect(adapter.delete?.("rides", "r1")).rejects.toBeInstanceOf(
    ServerNotFoundError,
  );
});
