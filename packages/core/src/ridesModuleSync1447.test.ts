import { expect, it } from "vitest";
import {
  createRidesModule,
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "./index.js";

const ridden = (files: ReturnType<typeof memoryRideFileStore>, id: string) => {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: id,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file(id),
    id,
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 10; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
};

it("1447-S5 a Ride uploaded with fewer lines than its file holds reports waiting until it is uploaded again", async () => {
  const files = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>();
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
  ridden(files, "r1");
  await rides.finish("r1");
  await rides.sync();
  expect(await rides.state("r1")).toEqual({ kind: "saved" });
  files.file("r1").append(JSON.stringify({ t: 1, extra: true }));
  const first = await rides.state("r1");
  await rides.finish("r1");
  await rides.sync();
  expect(first).toEqual({ kind: "waiting" });
  expect(await rides.state("r1")).toEqual({ kind: "saved" });
});

it("1447-S6 a refusal stored in a sync survives a later Ride's push throwing", async () => {
  const files = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>();
  ridden(files, "A");
  ridden(files, "B");
  const lines = (await files.read("A")).length;
  const first = createRidesModule({
    files,
    device,
    records: {
      list: async () => [],
      download: async () => null,
      upload: async (r) => {
        if (r.id === "A") return { refused: "reason" };
        throw new Error("network");
      },
      remove: async () => {},
    },
  });
  await first.finish("A");
  await first.finish("B");
  await first.sync().catch(() => undefined);
  const sent: string[] = [];
  const second = createRidesModule({
    files,
    device,
    records: {
      list: async () => [],
      download: async () => null,
      upload: async (r) => {
        sent.push(r.id);
        return 1;
      },
      remove: async () => {},
    },
  });
  await second.sync().catch(() => undefined);
  expect(lines).toBeGreaterThan(0);
  expect(sent).not.toContain("A");
  expect(await second.state("A")).toEqual({
    kind: "refused",
    reason: "reason",
  });
});

it("1445-S4 retry taken off the module or passed as a callback sends the Ride and does not throw", async () => {
  for (const signedIn of [undefined, () => true]) {
    const files = memoryRideFileStore();
    const device = memoryDeviceStore<RideUpload>();
    ridden(files, "A");
    let accept = false;
    const sent: string[] = [];
    const rides = createRidesModule({
      files,
      device,
      ...(signedIn ? { signedIn } : {}),
      records: {
        list: async () => [],
        download: async () => null,
        upload: async (r) => {
          sent.push(r.id);
          return accept ? 1 : { refused: "reason" };
        },
        remove: async () => {},
      },
    });
    await rides.finish("A");
    await rides.sync();
    expect((await rides.state("A")).kind).toBe("refused");
    accept = true;
    const { retry } = rides;
    const before = sent.length;
    expect(await retry("A")).toEqual({ kind: "saved" });
    expect(sent.length).toBeGreaterThan(before);
    const callbacks: ((id: string) => Promise<unknown>)[] = [rides.retry];
    await expect(callbacks[0]?.("A")).resolves.toBeDefined();
  }
});
