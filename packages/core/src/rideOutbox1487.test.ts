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

it("1487-S1 a saved Ride leaves no queue entry and a refused Ride is recorded as refused", async () => {
  expect(typeof mod?.createRideOutbox).toBe("function");
  const files = memoryRideFileStore();
  record(files, "r1");
  record(files, "r2");
  const device = memoryDeviceStore<RideUpload>();
  const uploads: RideUpload[] = [];
  const outbox = mod?.createRideOutbox({
    files,
    queue: device.outbox,
    client: {
      upload: async (ride) => {
        uploads.push(ride);
        return ride.id === "r1" ? 7 : { refused: "Bad Ride." };
      },
    },
  });
  expect(await outbox?.send("r1")).toBe("saved");
  expect(await outbox?.send("r2")).toBe("refused");
  expect(uploads.map((u) => u.id)).toEqual(["r1", "r2"]);
  expect(uploads[1]?.lines).toEqual(await files.read("r2"));
  expect(await device.outbox.load("rides.sendQueue")).toEqual([]);
  expect(await device.outbox.load("rides.refused")).toEqual([
    {
      id: '["r2","Bad Ride."]',
      failures: (await files.read("r2")).length,
      lastTriedAt: 0,
    },
  ]);
});

it("1487-S2 a null answer and a throw both queue the Ride with its failure count", async () => {
  expect(typeof mod?.createRideOutbox).toBe("function");
  const files = memoryRideFileStore();
  record(files, "r1");
  const device = memoryDeviceStore<RideUpload>();
  let mode: "null" | "throw" = "null";
  const outbox = mod?.createRideOutbox({
    files,
    queue: device.outbox,
    client: {
      upload: async () => {
        if (mode === "throw") throw new TypeError("offline");
        return null;
      },
    },
  });
  expect(await outbox?.send("r1")).toBe("queued");
  mode = "throw";
  expect(await outbox?.send("r1")).toBe("queued");
  expect(await device.outbox.load("rides.sendQueue")).toEqual([
    { id: "r1", failures: 0, lastTriedAt: 0 },
  ]);
});

it("1487-S1 a Ride refused again replaces its refusal and an unknown Ride is empty", async () => {
  expect(typeof mod?.createRideOutbox).toBe("function");
  const files = memoryRideFileStore();
  record(files, "r1");
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.refused", [
    { id: '["r1","Old."]', failures: 1, lastTriedAt: 0 },
    { id: "not json", failures: 1, lastTriedAt: 0 },
  ]);
  let reason = "New.";
  const outbox = mod?.createRideOutbox({
    files,
    queue: device.outbox,
    client: { upload: async () => ({ refused: reason }) },
  });
  expect(await outbox?.send("r1")).toBe("refused");
  expect((await device.outbox.load("rides.refused")).map((e) => e.id)).toEqual([
    "not json",
    '["r1","New."]',
  ]);
  reason = "";
  expect(await outbox?.send("nothing")).toBe("empty");
});

it("1790-S1 a finished Ride is in the upload queue while its first request is open", async () => {
  expect(typeof mod?.createRideOutbox).toBe("function");
  const files = memoryRideFileStore();
  record(files, "A");
  const device = memoryDeviceStore<RideUpload>();
  let opened: () => void = () => {};
  const open = new Promise<void>((resolve) => {
    opened = resolve;
  });
  const outbox = mod?.createRideOutbox({
    files,
    queue: device.outbox,
    client: {
      upload: () => {
        opened();
        return new Promise(() => {});
      },
    },
  });
  void outbox?.send("A");
  await open;
  expect(await device.outbox.load("rides.sendQueue")).toEqual([
    { id: "A", failures: 0, lastTriedAt: 0 },
  ]);
});

it("1787-S6 a drain skips a Ride whose send is still open", async () => {
  expect(typeof mod?.createRideOutbox).toBe("function");
  const files = memoryRideFileStore();
  record(files, "A");
  const asked: string[] = [];
  const gate: { open: () => void } = { open: () => {} };
  const begun = new Promise<void>((r) => {
    gate.open = r;
  });
  const outbox = mod?.createRideOutbox({
    files,
    queue: memoryDeviceStore<RideUpload>().outbox,
    client: {
      upload: async (ride: RideUpload) => {
        asked.push(ride.id);
        if (asked.length === 1) {
          gate.open();
          return new Promise<never>(() => {});
        }
        return 1;
      },
    },
  });
  void outbox?.send("A");
  await begun;
  await outbox?.drain();
  expect(asked).toEqual(["A"]);
});

const queueOf = async (
  device: ReturnType<typeof memoryDeviceStore<RideUpload>>,
) => device.outbox.load("rides.sendQueue");

it("1870-S1 a Ride sent while the client is not ready stays queued and calls no upload", async () => {
  const files = memoryRideFileStore();
  record(files, "r1");
  const device = memoryDeviceStore<RideUpload>();
  let calls = 0;
  const outbox = mod?.createRideOutbox({
    files,
    queue: device.outbox,
    ready: () => false,
    client: {
      upload: async () => {
        calls += 1;
        throw new Error("Rides sync has no records client");
      },
    },
  });
  expect(await outbox?.send("r1")).toBe("queued");
  expect(calls).toBe(0);
  expect(await queueOf(device)).toEqual([
    { id: "r1", failures: 0, lastTriedAt: 0 },
  ]);
});

it("1870-S2 a failing upload leaves the queue entry unchanged", async () => {
  const files = memoryRideFileStore();
  record(files, "r1");
  const device = memoryDeviceStore<RideUpload>();
  let calls = 0;
  const outbox = mod?.createRideOutbox({
    files,
    queue: device.outbox,
    client: {
      upload: async () => {
        calls += 1;
        throw new TypeError("offline");
      },
    },
  });
  expect(await outbox?.send("r1")).toBe("queued");
  expect(calls).toBe(1);
  expect(await queueOf(device)).toEqual([
    { id: "r1", failures: 0, lastTriedAt: 0 },
  ]);
});

it("1870-S4 the outbox keeps no failure count and sync passes ready", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(
    new URL("./rideOutbox.ts", import.meta.url),
    "utf8",
  );
  const web = readFileSync(
    new URL("../../web/src/ridesSync.ts", import.meta.url),
    "utf8",
  );
  const from = web.indexOf("createRideOutbox({");
  const block = web.slice(from, web.indexOf("lock:", from));
  expect(block).toContain("ready: () => current !== null");
  expect(core).not.toContain("previous?.failures");
  expect(core).not.toContain("lastTriedAt: now()");
});
