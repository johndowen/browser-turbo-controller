import { simulatedTurbo } from "./device.js";
import { Ride } from "./ride.js";
import { rideDeletion } from "./rideDeletion.js";
import {
  type DeletedRides,
  memoryDeletedRides,
  memoryRideFileStore,
  type RideFileStore,
} from "./ridefile.js";
import { type RideServer, RideSync } from "./rideSync.js";

const fail = (message: string): never => {
  throw new Error(message);
};
const assert = {
  equal(actual: unknown, expected: unknown): void {
    if (actual !== expected)
      fail(`expected ${String(expected)}, got ${String(actual)}`);
  },
  deepEqual(actual: unknown, expected: unknown): void {
    if (JSON.stringify(actual) !== JSON.stringify(expected))
      fail(
        `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
      );
  },
};

interface Device {
  readonly store: RideFileStore;
  readonly deleted: DeletedRides;
}

export interface ContractWorld {
  readonly server: RideServer;
  readonly signedOutServer: RideServer;
  readonly empty: () => Promise<boolean>;
}

const device = (): Device => ({
  store: memoryRideFileStore(),
  deleted: memoryDeletedRides(),
});

const START = 1_700_000_000_000;

function record(store: RideFileStore, id: string): void {
  let now = START;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file(id),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
}

const sync = async (d: Device, server: RideServer) =>
  new RideSync(d.store, d.deleted).sync(server);

const absentEverywhere = async (
  d: Device,
  server: RideServer,
  id: string,
): Promise<void> => {
  const copies = await rideDeletion({
    store: d.store,
    deleted: d.deleted,
    server,
  }).audit(id);
  assert.deepEqual(copies, {
    deviceStore: false,
    serverRow: false,
    serverBlob: false,
    deletedRecord: true,
  });
};

const ridden = async (server: RideServer): Promise<Device> => {
  const d = device();
  record(d.store, "r1");
  assert.equal(await sync(d, server), true);
  return d;
};

export const rideDeletionContract: Record<
  string,
  (world: ContractWorld) => Promise<void>
> = {
  "after a delete a sync on the same device leaves the Ride absent": async (
    w,
  ) => {
    const d = await ridden(w.server);
    await rideDeletion({ ...d, server: w.server }).remove("r1");
    await sync(d, w.server);
    await absentEverywhere(d, w.server, "r1");
    assert.equal(await w.empty(), true);
  },
  "after a delete a sync on a second device of the same account leaves the Ride absent":
    async (w) => {
      const first = await ridden(w.server);
      const second = device();
      await sync(second, w.server);
      assert.deepEqual(await second.store.ids(), ["r1"]);
      await rideDeletion({ ...first, server: w.server }).remove("r1");
      await sync(second, w.server);
      await absentEverywhere(second, w.server, "r1");
    },
  "after a delete a sign-out and sign-in leaves the Ride absent": async (w) => {
    const d = await ridden(w.server);
    await rideDeletion({ ...d, server: w.server }).remove("r1");
    await sync(d, w.signedOutServer).catch(() => false);
    await sync(d, w.server);
    await absentEverywhere(d, w.server, "r1");
  },
  "after a delete cleared site data and a sync leave the Ride absent": async (
    w,
  ) => {
    const d = await ridden(w.server);
    await rideDeletion({ ...d, server: w.server }).remove("r1");
    const cleared = device();
    await sync(cleared, w.server);
    await absentEverywhere(cleared, w.server, "r1");
  },
  "a delete made while offline is applied to the server at the next sync and the Ride does not return in between":
    async (w) => {
      const d = await ridden(w.server);
      const result = await rideDeletion({ ...d, server: null }).remove("r1");
      assert.equal(result.serverRemoved, false);
      assert.deepEqual(await d.store.ids(), []);
      assert.equal(await w.empty(), false);
      await sync(d, w.signedOutServer).catch(() => false);
      assert.deepEqual(await d.store.ids(), []);
      await sync(d, w.server);
      assert.equal(await w.empty(), true);
      await absentEverywhere(d, w.server, "r1");
    },
  "a crash after the deleted record is written but before the server delete still ends with the Ride absent and repeating the delete changes nothing":
    async (w) => {
      const d = await ridden(w.server);
      d.deleted.add("r1");
      await sync(d, w.server);
      await absentEverywhere(d, w.server, "r1");
      const deletion = rideDeletion({ ...d, server: w.server });
      await deletion.remove("r1");
      await deletion.remove("r1");
      await sync(d, w.server);
      await absentEverywhere(d, w.server, "r1");
      assert.equal(await w.empty(), true);
    },
};
