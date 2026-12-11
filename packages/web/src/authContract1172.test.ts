import type { Clerk } from "@clerk/clerk-js";
import { describe, expect, it, vi } from "vitest";
import { type AuthClient, loadAuth, resetAuthForTests } from "./auth.js";
import { loadClerkAuth } from "./clerkAuth.js";
import recorded from "./clerkRecorded/responses.json";
import { fakeAuth } from "./fakeAuth.js";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal("window", {
  location: { href: "https://app.test/", origin: "https://app.test" },
  history: { replaceState: () => {} },
});

type Clock = { now: number };
type Make = (clock: Clock) => Promise<AuthClient>;

const TTL = 60_000;

const clerkMade: Make = async (clock) => {
  let issued = 0;
  let token: { value: string; expires: number } | null = null;
  const state: { user: { id: string } | null } = { user: null };
  const session = {
    status: "active",
    getToken: async () => {
      if (!token || clock.now >= token.expires) {
        issued += 1;
        token = { value: `clerk-token-${issued}`, expires: clock.now + TTL };
      }
      return token.value;
    },
  };
  const attempt = {
    prepareFirstFactor: async () => {},
    attemptFirstFactor: async () => ({
      status: recorded.signInComplete.response.status,
      createdSessionId: recorded.signInComplete.response.created_session_id,
    }),
    supportedFirstFactors: [{ strategy: "email_code", emailAddressId: "e1" }],
  };
  const clerk = {
    load: async () => {},
    get user() {
      return state.user;
    },
    get session() {
      return state.user ? session : null;
    },
    client: { signIn: { create: async () => attempt } },
    setActive: async () => {
      state.user = { id: "u1" };
    },
    signOut: async () => {
      state.user = null;
      token = null;
    },
  };
  const auth = await loadClerkAuth("pk", (): Clerk => Object.create(clerk));
  await auth.sendEmailCode("a@example.com");
  await auth.verifyEmailCode("424242");
  return auth;
};

const fakeMade: Make = async (clock) => {
  store.clear();
  const auth = fakeAuth(() => clock.now);
  await auth.verifyEmailCode("424242");
  return auth;
};

const subjects: [string, Make][] = [
  ["fakeAuth", fakeMade],
  ["Clerk client", clerkMade],
];

const contract = {
  async tokenRefreshes(make: Make) {
    const clock = { now: 1_000 };
    const auth = await make(clock);
    const first = await auth.token();
    clock.now += TTL * 10;
    const second = await auth.token();
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
  },
  async sharedClient(make: Make) {
    const auth = await make({ now: 1_000 });
    resetAuthForTests(async () => auth);
    const a = await loadAuth();
    const b = await loadAuth();
    resetAuthForTests();
    expect(a).toBe(b);
  },
  async signedInDuringRefresh(make: Make) {
    const clock = { now: 1_000 };
    const auth = await make(clock);
    await auth.token();
    clock.now += TTL * 10;
    const refreshing = auth.token();
    expect(auth.user()).not.toBeNull();
    await refreshing;
    expect(auth.user()).not.toBeNull();
  },
  async signOutSeenByAll(make: Make) {
    const auth = await make({ now: 1_000 });
    resetAuthForTests(async () => auth);
    const holderA = await loadAuth();
    const holderB = await loadAuth();
    resetAuthForTests();
    await holderA.signOut();
    expect(holderA.user()).toBeNull();
    expect(holderB.user()).toBeNull();
  },
};

describe.each(subjects)("1172 contract: %s", (_name, make) => {
  it("1172-S1 a token is replaced by a fresh one after its expiry", () =>
    contract.tokenRefreshes(make));
  it("1172-S2 loadAuth gives the same client each time", () =>
    contract.sharedClient(make));
  it("1172-S3 user() stays signed in while a token refresh is in flight", () =>
    contract.signedInDuringRefresh(make));
  it("1172-S4 signOut() leaves every holder of the client without a user", () =>
    contract.signOutSeenByAll(make));
});

describe("1172-S5 the contract catches a fake that drifts", () => {
  it("1172-S5 fails when user() returns null during a refresh", async () => {
    const broken: Make = async (clock) => {
      const inner = await fakeMade(clock);
      let refreshing = false;
      return {
        ...inner,
        user: () => (refreshing ? null : inner.user()),
        token: async () => {
          refreshing = true;
          await Promise.resolve();
          refreshing = false;
          return inner.token();
        },
      };
    };
    await expect(contract.signedInDuringRefresh(broken)).rejects.toThrow();
  });
});
