import { listRides, memoryRideFileStore } from "@turbo/core";
import { expect, it } from "vitest";

it("1122-S3 the device lists its own Ride Files when no account answer is given", async () => {
  expect(await listRides(memoryRideFileStore())).toEqual([]);
});
