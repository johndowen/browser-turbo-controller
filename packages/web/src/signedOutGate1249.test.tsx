import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberedSessionValid } from "./accountIdentity.js";
import {
  type AuthClient,
  loadAuth,
  rememberSession,
  resetAuthForTests,
} from "./auth.js";
import { SignInScreen } from "./SignInGate.js";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthForTests();
});

const client = (id: string | null, expiry: number | null): AuthClient => ({
  user: () => (id ? { id, name: null, email: null } : null),
  sessionExpiry: () => expiry,
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
  token: async () => null,
});

describe("1249 signed-out gate", () => {
  it("1249-S1 the sign-in screen has an explanation and the privacy information only", () => {
    const html = renderToStaticMarkup(<SignInScreen onSignedIn={() => {}} />);
    expect(html).toContain("Sign in");
    expect(html).toContain("Privacy");
    expect(html).not.toContain("Calendar");
    expect(html).not.toContain("Start a Ride");
  });
  it("1249-S2 the sign-in screen does not offer look around or say sign-in is optional", () => {
    const html = renderToStaticMarkup(<SignInScreen onSignedIn={() => {}} />);
    expect(html).not.toContain("Look around first");
    expect(html).not.toContain("Set me up");
    expect(html).not.toMatch(/optional|never needs/i);
  });
  it("1249-S3 a remembered unexpired session counts as signed in offline", async () => {
    store.set("account-id", "u1");
    store.set("account-session-expiry", String(Date.now() + 3_600_000));
    expect(rememberedSessionValid()).toBe(true);
  });
  it("1249-S4 a remembered expired session does not", () => {
    store.set("account-id", "u1");
    store.set("account-session-expiry", String(Date.now() - 1));
    expect(rememberedSessionValid()).toBe(false);
  });
  it("1249-S5 a loaded client with no user forgets the session", async () => {
    store.set("account-id", "u1");
    store.set("account-session-expiry", String(Date.now() + 3_600_000));
    resetAuthForTests(async () => client(null, null));
    await loadAuth();
    expect(rememberedSessionValid()).toBe(false);
  });
  it("1249-S8 a signed-in client is remembered with its id and expiry", async () => {
    resetAuthForTests(async () => client("u2", Date.now() + 5_000_000));
    await loadAuth();
    expect(store.get("account-id")).toBe("u2");
    expect(rememberedSessionValid()).toBe(true);
  });
  it("1249-S6 a session ending during a Ride leaves the Ride lines alone and is seen only after", () => {
    const rideLines = ['{"t":1}', '{"t":2}'];
    const before = [...rideLines];
    store.set("ride-file", rideLines.join("\n"));
    store.set("account-id", "u1");
    store.set("account-session-expiry", String(Date.now() + 1000));
    expect(rememberedSessionValid(Date.now() + 2000)).toBe(false);
    expect(store.get("ride-file")?.split("\n")).toEqual(before);
    expect(store.get("account-id")).toBe("u1");
  });
  it("1249-S7 completing sign-in remembers the account and the screen offers no set-up itself", async () => {
    const html = renderToStaticMarkup(<SignInScreen onSignedIn={() => {}} />);
    expect(html).not.toContain("Set me up");
    resetAuthForTests(async () => client("u3", Date.now() + 5_000_000));
    const auth = await loadAuth();
    rememberSession(auth);
    expect(store.get("account-id")).toBe("u3");
  });
});
