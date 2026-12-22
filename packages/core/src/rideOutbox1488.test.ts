import { expect, it } from "vitest";
import {
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "./index.js";

const mod = await import("./rideOutbox.js").catch(() => undefined);

const record = (store: ReturnType<typeof memoryRideFileStore>, id: string) => {
  let now = Date.parse("2026-12-05T08:00:00Z");
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name: id,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file(id),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
};

const queued = (...ids: string[]) =>
  ids.map((id) => ({ id, failures: 0, lastTriedAt: 0 }));

it("1488-S1 each sync sends the newest waiting Ride first and one failing Ride does not stop the others", async () => {
  const files = memoryRideFileStore();
  for (const id of ["r1", "r2", "r3"]) record(files, id);
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.sendQueue", queued("r1", "r2", "r3"));
  const asked: string[] = [];
  const outbox = mod?.createRideOutbox({
    files,
    queue: device.outbox,
    now: () => 9,
    client: {
      upload: async (ride) => {
        asked.push(ride.id);
        if (ride.id === "r2") throw new Error("503");
        return 1;
      },
    },
  });
  const answer = await outbox?.drain?.();
  expect(asked).toEqual(["r3", "r2", "r1"]);
  expect(answer).toBe(1);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([
    { id: "r2", failures: 1, lastTriedAt: 9 },
  ]);
});

it("1488-S2 two outboxes sharing a lock upload a waiting Ride once", async () => {
  const files = memoryRideFileStore();
  record(files, "r1");
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.sendQueue", queued("r1"));
  const asked: string[] = [];
  const client = {
    upload: async (ride: RideUpload) => {
      asked.push(ride.id);
      return 1;
    },
  };
  let tail: Promise<unknown> = Promise.resolve();
  let ran = 0;
  const lock = (run: () => Promise<number>) => {
    const result = tail.then(() => {
      ran++;
      return run();
    });
    tail = result.catch(() => {});
    return result;
  };
  const make = () =>
    mod?.createRideOutbox({ files, queue: device.outbox, client, lock });
  const a = make();
  const b = make();
  const answers = await Promise.all([a?.drain?.(), b?.drain?.(), a?.drain?.()]);
  expect(asked).toEqual(["r1"]);
  expect(ran).toBe(2);
  expect(answers).toEqual([0, 0, 0]);
});
