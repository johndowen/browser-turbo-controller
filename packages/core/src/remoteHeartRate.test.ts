import { describe, expect, it } from "vitest";
import {
  applyRemoteCommand,
  encodeRemoteStatus,
  heartRateHold,
  memoryRideFile,
  parseRemoteMessage,
  Ride,
  remoteStatus,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

function ride(text = "Base\n-20m Z2 HR\n-5m 60%", strap = true) {
  const turbo = simulatedTurbo();
  const hr = simulatedHeartRateStrap(130);
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "Hold",
    text,
    ftp: 200,
    thresholdHeartRate: 170,
    turbo,
    heartRateStrap: strap ? hr : null,
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
    }
  };
  run(1);
  return { ride: result.ride, hr, run };
}

const status = (r: Ride) => {
  const s = remoteStatus(r).ride;
  if (!s) throw new Error("no status");
  return s;
};

const act = () => {};

describe("the Remote's status during a Heart-rate Step", () => {
  it("carries the kind of the Step, the target heart rate and the Heart-rate Adjustment", () => {
    const { ride: r } = ride();
    const s = status(r);
    expect(s.stepKind).toBe("heart-rate");
    expect(s.targetHeartRate).toBe(heartRateHold(r.state)?.targetBpm);
    expect(s.heartRateAdjustment).toBe(0);
    r.adjust(1);
    r.adjust(1);
    expect(status(r).heartRateAdjustment).toBe(2);
    expect(status(r).targetHeartRate).toBe(heartRateHold(r.state)?.targetBpm);
  });

  it("says the kind is power and has no target heart rate in a power Step", () => {
    const { ride: r } = ride("Base\n-10m 60%");
    expect(status(r)).toMatchObject({
      stepKind: "power",
      targetHeartRate: null,
      hold: "none",
    });
  });

  it("the + button is disabled when the target heart rate is at the ceiling", () => {
    const { ride: r } = ride();
    expect(status(r)).toMatchObject({ canRaise: true });
    for (let i = 0; i < 100; i++) r.adjust(1);
    expect(status(r)).toMatchObject({ canRaise: false, targetHeartRate: 169 });
  });

  it("the - button is disabled when the target heart rate is at the floor", () => {
    const { ride: r } = ride();
    expect(status(r)).toMatchObject({ canLower: true });
    for (let i = 0; i < 100; i++) r.adjust(-1);
    expect(status(r)).toMatchObject({ canLower: false, targetHeartRate: 90 });
  });

  it("the Remote disables + and - at the same floor and ceiling as the Ride screen", () => {
    const { ride: r } = ride();
    for (let i = 0; i < 100; i++) r.adjust(1);
    expect(status(r).targetHeartRate).toBe(heartRateHold(r.state)?.ceilingBpm);
    for (let i = 0; i < 100; i++) r.adjust(-1);
    expect(status(r).targetHeartRate).toBe(heartRateHold(r.state)?.floorBpm);
  });

  it("says the state of the hold: settling, holding, at a limit, lost and none", () => {
    const { ride: r, hr, run } = ride();
    run(3);
    expect(status(r).hold).toBe("settling");
    hr.setHeartRate(150);
    run(75);
    expect(status(r).hold).toBe("holding");
    hr.setHeartRate(100);
    run(1100);
    expect(status(r)).toMatchObject({ hold: "limit", holdLimit: "highest" });
    const lost = ride();
    lost.run(2);
    lost.hr.setHeartRate(0);
    lost.run(2);
    expect(status(lost.ride).hold).toBe("lost");
    expect(status(ride(undefined, false).ride).hold).toBe("none");
  });

  it("carries the 120% of FTP ceiling in watts when the hold reaches it", () => {
    const { ride: r, hr, run } = ride();
    hr.setHeartRate(100);
    run(1100);
    expect(status(r).holdCeilingWatts).toBe(240);
  });

  it("matches the Ride for the same samples after a round trip", () => {
    const { ride: r, hr, run } = ride();
    hr.setHeartRate(165);
    run(200);
    const parsed = parseRemoteMessage(encodeRemoteStatus(remoteStatus(r)));
    expect(parsed).toMatchObject({
      kind: "status",
      status: { ride: { ...status(r) } },
    });
  });
});

describe("the Remote's Adjust command", () => {
  it("applies a Heart-rate Adjustment during a Heart-rate Step", () => {
    const { ride: r } = ride();
    applyRemoteCommand(r, "raise", act);
    applyRemoteCommand(r, "raise", act);
    applyRemoteCommand(r, "lower", act);
    expect(r.state.adjustment).toBe(0);
    expect(heartRateHold(r.state)?.adjustmentBpm).toBe(1);
  });

  it("applies an Intensity Adjustment during a power Step", () => {
    const { ride: r } = ride("Base\n-10m 60%");
    applyRemoteCommand(r, "raise", act);
    expect(r.state.adjustment).toBe(1);
  });

  it("gives an older message version the update state", () => {
    expect(
      parseRemoteMessage(JSON.stringify({ v: 1, type: "status", ride: null })),
    ).toEqual({ kind: "update-needed" });
  });
});
