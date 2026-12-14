import { describe, expect, it } from "vitest";
import {
  decideGate,
  isRideActive,
  onRideActiveChange,
  setRideActive,
} from "./sessionGate.js";

const NOW = 1_000;
describe("1346 sign-in gate", () => {
  it("1346-S1 nobody signed in shows the sign-in screen only", () => {
    expect(
      decideGate({
        reachable: true,
        signedIn: false,
        storedExpiry: null,
        now: NOW,
      }),
    ).toBe("out");
  });
  it("1346-S3 offline with a later expiry is signed in", () => {
    expect(
      decideGate({
        reachable: false,
        signedIn: false,
        storedExpiry: NOW + 1,
        now: NOW,
      }),
    ).toBe("in");
  });
  it("1346-S4 offline with an earlier expiry shows the sign-in screen", () => {
    expect(
      decideGate({
        reachable: false,
        signedIn: false,
        storedExpiry: NOW - 1,
        now: NOW,
      }),
    ).toBe("unreachable");
  });
  it("1346-S5 online with no active session wins over a stored expiry", () => {
    expect(
      decideGate({
        reachable: true,
        signedIn: false,
        storedExpiry: NOW + 99,
        now: NOW,
      }),
    ).toBe("out");
  });
  it("1346-S7 online with a session opens the app", () => {
    expect(
      decideGate({
        reachable: true,
        signedIn: true,
        storedExpiry: null,
        now: NOW,
      }),
    ).toBe("in");
  });
  it("1346-S10 unreachable with no stored session says so", () => {
    expect(
      decideGate({
        reachable: false,
        signedIn: false,
        storedExpiry: null,
        now: NOW,
      }),
    ).toBe("unreachable");
  });
  it("1346-S6 the gate is told when a Ride is active and when it ends", () => {
    const seen: boolean[] = [];
    const off = onRideActiveChange(() => seen.push(isRideActive()));
    setRideActive(true);
    setRideActive(false);
    off();
    expect(seen).toEqual([true, false]);
  });
});
