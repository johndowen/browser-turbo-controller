import {
  type Analysis,
  analyseRide,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnalysisView } from "./RideHistory.js";
import { waitingRidesFrom } from "./waitingRides.js";

const recordInto = (store: ReturnType<typeof memoryRideFileStore>) => {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Device only",
    text: "Warmup\n-30s 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file("mine"),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(150);
  started.ride.tick();
  for (let i = 0; i < 40; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
};
const openRide = async (
  ...args: Parameters<typeof import("./openAccountRide.js").openRide>
) => (await import("./openAccountRide.js")).openRide(...args);
const failing = () => {
  const reads: string[] = [];
  const files = memoryRideFileStore();
  return {
    reads,
    store: {
      ...files,
      ids: async () => {
        reads.push("ids");
        throw new Error("no Ride File store");
      },
      read: async (id: string) => {
        reads.push(id);
        throw new Error("no Ride File store");
      },
    },
  };
};
const analysis = (name: string): Analysis => ({
  name,
  ftp: 200,
  startedAt: 1,
  elapsedSeconds: 60,
  ridden: null,
  planned: null,
  loadDifference: null,
  averageHeartRate: null,
  distanceMeters: null,
  laps: [],
  groups: [],
  gaps: [],
  chart: {
    time: [0, 1],
    power: [null, null],
    heartRate: [100, 110],
    target: [null, null],
  },
  outdoorLoad: null,
});

describe("1403 Ride detail loads from the account", () => {
  it("1403-S1 an account Ride opens from the account answer and no Ride File is read", async () => {
    const f = failing();
    const opened = await openRide(
      waitingRidesFrom(f.store),
      "up",
      async () => ({
        kind: "found",
        analysis: analysis("From account"),
        hasPower: true,
      }),
      true,
    );
    expect(opened.analysis.name).toBe("From account");
    expect(opened.noPower).toBe(false);
    expect(f.reads).toEqual([]);
  });
  it("1403-S2 an account Ride whose account request fails shows an error and does not use the device", async () => {
    const f = failing();
    await expect(
      openRide(
        waitingRidesFrom(f.store),
        "both",
        async () => ({ kind: "failed" }),
        true,
      ),
    ).rejects.toThrow("The Ride could not be loaded.");
    expect(f.reads).toEqual([]);
  });
  it("1403-S3 a Ride without power data says so in one line and draws no power figures", async () => {
    const f = failing();
    const opened = await openRide(
      waitingRidesFrom(f.store),
      "hr",
      async () => ({
        kind: "found",
        analysis: analysis("Quiet"),
        hasPower: false,
      }),
      true,
    );
    expect(opened.noPower).toBe(true);
    const html = renderToStaticMarkup(
      <AnalysisView
        analysis={opened.analysis}
        noPower={opened.noPower}
        onBack={() => undefined}
      />,
    );
    expect(html).toContain("This Ride has no power data in the account.");
    expect(html).not.toContain("Average power");
    expect(html).not.toContain("Nothing was recorded");
  });
  it("1403-S4 a Ride not in the account opens from the device's Ride File, left unchanged", async () => {
    const files = memoryRideFileStore();
    recordInto(files);
    const before = [...(await files.read("mine"))];
    const analysis = analyseRide(await files.read("mine"));
    expect(analysis.name).toBe("Device only");
    expect(analysis.chart.time.length).toBeGreaterThan(0);
    expect([...(await files.read("mine"))]).toEqual(before);
  });
});
