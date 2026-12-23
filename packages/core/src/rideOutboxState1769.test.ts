import { expect, it } from "vitest";
import {
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideOutbox,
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

const state = (outbox: RideOutbox | undefined, id: string) =>
  outbox && "state" in outbox ? outbox.state(id) : Promise.resolve("missing");
const retry = (outbox: RideOutbox | undefined, id: string) =>
  outbox && "retry" in outbox ? outbox.retry(id) : Promise.resolve("missing");

it("1769-S1 state answers waiting, refused or none from the upload queue only", async () => {
  expect(typeof mod?.createRideOutbox).toBe("function");
  const files = memoryRideFileStore();
  for (const id of ["A", "B", "C", "D"]) record(files, id);
  const n = async (id: string) => (await files.read(id)).length;
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.sendQueue", [
    { id: "A", failures: 2, lastTriedAt: 5 },
  ]);
  await device.outbox.save("rides.refused", [
    { id: '["B","Bad Ride."]', failures: await n("B"), lastTriedAt: 0 },
    { id: '["D","Old."]', failures: (await n("D")) - 1, lastTriedAt: 0 },
  ]);
  await device.outbox.save("rides.uploads", [
    { id: "C", failures: 0, lastTriedAt: 0 },
  ]);
  const outbox = mod?.createRideOutbox({
    files,
    queue: device.outbox,
    client: { upload: async () => 7 },
  });
  expect(await state(outbox, "A")).toEqual({ kind: "waiting" });
  expect(await state(outbox, "B")).toEqual({
    kind: "refused",
    reason: "Bad Ride.",
  });
  expect(await state(outbox, "C")).toEqual({ kind: "none" });
  expect(await state(outbox, "D")).toEqual({ kind: "none" });
});

it("1769-S2 retry clears the refusal and sends through the upload queue", async () => {
  expect(typeof mod?.createRideOutbox).toBe("function");
  const files = memoryRideFileStore();
  record(files, "A");
  record(files, "B");
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.refused", [
    { id: '["A","Bad Ride."]', failures: 1, lastTriedAt: 0 },
    { id: '["B","Bad Ride."]', failures: 1, lastTriedAt: 0 },
  ]);
  const answers: (number | null)[] = [7, null];
  const sent: string[] = [];
  const outbox = mod?.createRideOutbox({
    files,
    queue: device.outbox,
    now: () => 5,
    client: {
      upload: async (ride) => {
        sent.push(ride.id);
        return answers.shift() ?? null;
      },
    },
  });
  expect(await retry(outbox, "A")).toBe("saved");
  expect(await retry(outbox, "B")).toBe("queued");
  expect(sent).toEqual(["A", "B"]);
  expect(await device.outbox.load("rides.refused")).toEqual([]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([
    { id: "B", failures: 1, lastTriedAt: 5 },
  ]);
});
