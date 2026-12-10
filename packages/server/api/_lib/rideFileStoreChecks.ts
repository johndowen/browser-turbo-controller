import assert from "node:assert/strict";
import type { AccountBlobs } from "./account.js";
import type { RideBlobs } from "./rides.js";

export const rideFileStoreChecks = async (
  make: () => { rideBlobs: RideBlobs; accountBlobs: AccountBlobs },
): Promise<void> => {
  const { rideBlobs: b, accountBlobs: a } = make();
  const bytes = new Uint8Array([0, 1, 2, 250, 255, 0, 92]);
  await b.put("rides/u1/r1.json.gz", bytes);
  assert.deepEqual(await b.get("rides/u1/r1.json.gz"), bytes);
  await b.put("rides/u1/r1.json.gz", new Uint8Array([9]));
  assert.deepEqual(await b.get("rides/u1/r1.json.gz"), new Uint8Array([9]));
  assert.equal(await b.get("rides/u1/missing.json.gz"), null);
  await b.put("rides/u1/r2.json.gz", bytes);
  await b.put("rides/u2/r3.json.gz", bytes);
  const listed = await b.list();
  assert.deepEqual(listed.map((l) => l.pathname).sort(), [
    "rides/u1/r1.json.gz",
    "rides/u1/r2.json.gz",
    "rides/u2/r3.json.gz",
  ]);
  for (const l of listed) assert.equal(typeof l.uploadedAt, "number");
  await b.remove(["rides/u1/r1.json.gz"]);
  assert.equal(await b.get("rides/u1/r1.json.gz"), null);
  assert.deepEqual(await b.get("rides/u1/r2.json.gz"), bytes);
  await a.removeAllFor("u1");
  assert.equal(await b.get("rides/u1/r2.json.gz"), null);
  assert.deepEqual(await b.get("rides/u2/r3.json.gz"), bytes);
};
