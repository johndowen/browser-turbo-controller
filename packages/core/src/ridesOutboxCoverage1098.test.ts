import { expect, it } from "vitest";
import {
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "./index.js";
import { createRidesModule } from "./ridesModule.js";

it("1098 the Rides module uploads a finished Ride file once and again only after the file changes", async () => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "a",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("a"),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  const uploads: string[] = [];
  const info = {
    id: "a",
    startedAt: now,
    durationSeconds: 30,
    load: null,
    source: "recorded",
    name: "a",
  };
  const device = memoryDeviceStore<RideUpload>();
  const rides = createRidesModule({
    files,
    device,
    records: {
      list: async () =>
        uploads.length > 0 ? [{ ...info, version: uploads.length }] : [],
      download: async () => null,
      upload: async (ride) => {
        uploads.push(ride.id);
        return uploads.length;
      },
      remove: async () => {},
    },
  });
  await rides.sync();
  await rides.sync();
  expect(uploads).toEqual(["a"]);
  expect(await device.outbox.load("rides.uploads")).toEqual([]);
  await device.outbox.save("rides.uploaded", []);
  await rides.sync();
  expect(uploads).toEqual(["a"]);
  const held = (await device.load("rides"))[0];
  if (!held) throw new Error("no ride held");
  const { summary: _summary, ...bare } = held;
  await device.save("rides", [bare]);
  await rides.sync();
  expect(uploads).toEqual(["a", "a", "a"]);
  files.file("a").append((await files.read("a")).at(-1) ?? "");
  await rides.sync();
  expect(uploads).toEqual(["a", "a", "a", "a"]);
});

it("1098 a Ride whose upload failed stays in the outbox and uploads on the next sync", async () => {
  const files = memoryRideFileStore();
  files.file("b").append('{"type":"x"}');
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.uploads", [
    { id: "b", failures: 0, lastTriedAt: 0 },
  ]);
  const rides = createRidesModule({
    files,
    device,
    records: {
      list: async () => [],
      download: async () => null,
      upload: async () => 1,
      remove: async () => {},
    },
  });
  await rides.sync();
  expect(await device.outbox.load("rides.uploads")).toEqual([
    { id: "b", failures: 0, lastTriedAt: 0 },
  ]);
});

const recordRide = (
  files: ReturnType<typeof memoryRideFileStore>,
  id: string,
) => {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: id,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file(id),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
};

const refusalWorld = async () => {
  const files = memoryRideFileStore();
  recordRide(files, "A");
  recordRide(files, "B");
  const puts: string[] = [];
  const held = new Map<string, number>();
  const records = {
    list: async () =>
      [...held].map(([id, version]) => ({
        id,
        startedAt: 1,
        durationSeconds: 1,
        load: null,
        source: "recorded",
        name: id,
        version,
      })),
    download: async () => null,
    upload: async (ride: RideUpload) => {
      puts.push(ride.id);
      if (ride.id === "A") return { refused: "Bad Ride." };
      held.set(ride.id, 1);
      return 1;
    },
    remove: async () => {},
  };
  const device = memoryDeviceStore<RideUpload>();
  let token = true;
  const open = () =>
    createRidesModule({ files, device, records, signedIn: () => token });
  const setToken = (t: boolean) => {
    token = t;
  };
  return { files, puts, device, records, open, setToken };
};

it("787-S1 a refused Ride is not counted as reached the account and does not stop another Ride", async () => {
  const w = await refusalWorld();
  const rides = w.open();
  await rides.sync();
  expect(await rides.reachedAccount("A")).toBe(false);
  expect(await rides.state("A")).toEqual({
    kind: "refused",
    reason: "Bad Ride.",
  });
  expect(await rides.reachedAccount("B")).toBe(true);
  expect(await rides.state("B")).toEqual({ kind: "saved" });
  const ledger = await w.device.outbox.load("rides.uploaded");
  expect(ledger.map((e) => e.id)).toEqual(["B"]);
  const times = await w.device.outbox.load("rides.uploadedAt");
  expect(times.map((e) => e.id)).not.toContain("A");
});

it("787-S2 a refusal survives a reload, is not retried and leaves the Ride lines alone", async () => {
  const w = await refusalWorld();
  await w.open().sync();
  const before = [...(await w.files.read("A"))];
  const putsBefore = w.puts.filter((id) => id === "A").length;
  const again = w.open();
  await again.sync();
  await again.sync();
  expect(await again.state("A")).toEqual({
    kind: "refused",
    reason: "Bad Ride.",
  });
  expect(w.puts.filter((id) => id === "A").length).toBe(putsBefore);
  expect([...(await w.files.read("A"))]).toEqual(before);
});

it("787-S4 without a sign-in token an unsynced Ride is not signed in, a refused Ride stays refused", async () => {
  const w = await refusalWorld();
  await w.open().sync();
  recordRide(w.files, "C");
  w.setToken(false);
  const rides = w.open();
  expect(await rides.state("C")).toEqual({ kind: "notSignedIn" });
  expect((await rides.state("A")).kind).toBe("refused");
  expect(await rides.state("B")).toEqual({ kind: "saved" });
  w.setToken(true);
  expect(await rides.state("C")).toEqual({ kind: "waiting" });
});

it("787-S6 retry clears the refusal when the server now accepts", async () => {
  const w = await refusalWorld();
  const rides = w.open();
  await rides.sync();
  let accept = false;
  const wrapped = createRidesModule({
    files: w.files,
    device: w.device,
    records: {
      ...w.records,
      upload: async (ride) => {
        if (!accept) return w.records.upload(ride);
        await w.records.upload({ ...ride, id: "B" });
        return 1;
      },
    },
  });
  expect((await wrapped.retry("A")).kind).toBe("refused");
  accept = true;
  expect((await wrapped.retry("A")).kind).toBe("saved");
  const reopened = w.open();
  expect((await reopened.state("A")).kind).not.toBe("refused");
});

const resendWorld = async (listAnswer: "marked" | "empty") => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "R",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("R"),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  const reads: string[] = [];
  const uploads: { id: string; lines: readonly string[] }[] = [];
  const info = {
    id: "R",
    startedAt: now,
    durationSeconds: 30,
    load: null,
    source: "recorded",
    name: "R",
    version: 1,
    fileMissing: true,
  };
  const rides = createRidesModule({
    files,
    device: memoryDeviceStore<RideUpload>(),
    records: {
      changes: async () => {
        reads.push("changes");
        return { rides: [info], deleted: [], cursor: 1, full: false };
      },
      list: async () => {
        reads.push("list");
        return listAnswer === "marked" ? [info] : [];
      },
      download: async () => null,
      upload: async (ride) => {
        uploads.push({ id: ride.id, lines: ride.lines });
        return 2;
      },
      remove: async () => {},
    },
  });
  await rides.sync();
  reads.length = 0;
  uploads.length = 0;
  return { rides, reads, uploads, files };
};

it("1624-S1 a second sync reads the Ride list once, from changes only", async () => {
  const { rides, reads } = await resendWorld("marked");
  await rides.sync();
  expect(reads).toEqual(["changes"]);
});

it("1624-S2 the Rides to send again come from the changes answer", async () => {
  const { rides, uploads, files } = await resendWorld("empty");
  await rides.sync();
  expect(uploads).toEqual([{ id: "R", lines: await files.read("R") }]);
});
