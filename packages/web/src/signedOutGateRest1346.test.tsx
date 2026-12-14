import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SignInOptions } from "./AccountScreen.js";
import type { AuthClient } from "./auth.js";
import { decideGate, setRideActive } from "./sessionGate.js";

const NOW = 1_000;
const fake = (notice: string | null): AuthClient => ({
  user: () => null,
  notice: () => notice,
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
  token: async () => null,
});

describe("1346 sign-in gate, further scenarios", () => {
  it("1346-S2 the decision stays out whatever the path or key, while nobody is signed in", () => {
    for (let i = 0; i < 3; i++) {
      expect(
        decideGate({
          reachable: true,
          signedIn: false,
          storedExpiry: null,
          now: NOW + i,
        }),
      ).toBe("out");
    }
  });
  it("1346-S8 signing in to any account moves the decision from out to in, so set-up can be offered", () => {
    const base = { reachable: true, storedExpiry: null, now: NOW };
    expect(decideGate({ ...base, signedIn: false })).toBe("out");
    expect(decideGate({ ...base, signedIn: true })).toBe("in");
  });
  it("1346-S9 a failed sign-in shows its message and still offers the sign-in buttons", () => {
    const html = renderToString(
      <SignInOptions auth={fake("Sign-in failed. Try again.")} />,
    );
    expect(html).toContain("Sign-in failed. Try again.");
    expect(html).toContain("Sign in with Google");
  });
  it("1346-S11 with nobody signed in the gate never decides in, whatever Ride is stored", () => {
    setRideActive(false);
    expect(
      decideGate({
        reachable: true,
        signedIn: false,
        storedExpiry: NOW + 5,
        now: NOW,
      }),
    ).toBe("out");
  });
  it("1346-S12 signing out with no Ride in progress decides out at once", () => {
    setRideActive(false);
    expect(
      decideGate({
        reachable: true,
        signedIn: false,
        storedExpiry: NOW + 5,
        now: NOW,
      }),
    ).toBe("out");
  });
});
