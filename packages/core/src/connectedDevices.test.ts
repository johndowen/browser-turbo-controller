import { describe, expect, it } from "vitest";
import { connectedDevices } from "./connectedDevices.js";
import { simulatedHeartRateStrap, simulatedTurbo } from "./device.js";

describe("connected devices", () => {
  it("starts with nothing connected", () => {
    const owner = connectedDevices();
    expect(owner.connectedKinds()).toEqual([]);
    expect(owner.state("turbo")).toBe("none");
  });

  it("holds a handed-over device and reports the state per kind", () => {
    const owner = connectedDevices();
    const turbo = simulatedTurbo();
    owner.pairTurbo(turbo);
    owner.pairSensor("strap", simulatedHeartRateStrap());
    expect(owner.turbo).toBe(turbo);
    expect(owner.connectedKinds()).toEqual(["turbo", "strap"]);
    expect(owner.state("meter")).toBe("none");
    turbo.drop();
    expect(owner.state("turbo")).toBe("dropped");
    expect(owner.connectedKinds()).toEqual(["strap"]);
  });

  it("forgets a device only when unpaired, and replaces on re-pair", () => {
    const owner = connectedDevices();
    const first = simulatedTurbo();
    const second = simulatedTurbo();
    owner.pairTurbo(first);
    owner.pairTurbo(second);
    expect(owner.turbo).toBe(second);
    owner.unpair("turbo");
    expect(owner.turbo).toBeNull();
    expect(owner.state("turbo")).toBe("none");
  });

  it("tells subscribers about changes until they unsubscribe", () => {
    const owner = connectedDevices();
    let calls = 0;
    const off = owner.subscribe(() => calls++);
    owner.pairTurbo(simulatedTurbo());
    owner.unpair("turbo");
    off();
    owner.pairTurbo(simulatedTurbo());
    expect(calls).toBe(2);
  });
});
