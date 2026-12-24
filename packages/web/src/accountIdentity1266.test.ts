import type { Clerk } from "@clerk/clerk-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type AuthClient, loadAuth, resetAuthForTests } from "./auth.js";
import { loadClerkAuth } from "./clerkAuth.js";
import { fakeAuth } from "./fakeAuth.js";

const identity = await import("./accountIdentity.js").catch(() => undefined);
const subscribe = (fn: (id: string | null) => void): (() => void) => {
  const on = identity?.onAccountChange;
  return on ? on(fn) : () => {};
};
const remembered = (): string | null =>
  identity ? identity.rememberedAccountId() : "missing";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.unstubAllGlobals();
  vi.stubGlobal("window", {
    location: { href: "https://app.test/", origin: "https://app.test" },
    history: { replaceState: () => {} },
  });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  resetAuthForTests();
});

const isClerk = (value: unknown): value is Clerk => true;
const asClerk = (value: unknown): Clerk => {
  if (!isClerk(value)) throw new Error("not a clerk");
  return value;
};

type U = { id: string } | null;
const clerkStub = (initial: U, withListener: boolean) => {
  const state: { user: U; listener: ((r: { user: U }) => void) | null } = {
    user: initial,
    listener: null,
  };
  const clerk = {
    load: async () => {},
    get user() {
      return state.user;
    },
    session: null,
    client: {
      signIn: {
        create: async () => ({
          supportedFirstFactors: [
            { strategy: "email_code", emailAddressId: "e1" },
          ],
          prepareFirstFactor: async () => {},
          attemptFirstFactor: async () => {
            return { status: "complete", createdSessionId: "s1" };
          },
        }),
      },
    },
    setActive: async () => {
      state.user = { id: "user_c" };
    },
    signOut: async () => {
      state.user = null;
    },
    ...(withListener
      ? {
          addListener: (fn: (r: { user: U }) => void) => {
            state.listener = fn;
            return () => {};
          },
        }
      : {}),
  };
  return { state, clerk: asClerk(clerk) };
};

const client = (id: string): AuthClient => ({
  user: () => ({ id, name: null, email: "a@example.com" }),
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
  token: async () => "tok",
});

describe("1266 account identity", () => {
  it("1266-S1 fakeAuth tells subscribers of sign-in and sign-out once each", async () => {
    const seen: (string | null)[] = [];
    subscribe((id) => seen.push(id));
    expect(seen).toEqual([]);
    const auth = fakeAuth();
    await auth.verifyEmailCode("1");
    await auth.signOut();
    expect(seen).toEqual(["fake-user", null]);
  });

  it("1266-S2 clerk listener reports only real account changes", async () => {
    const { state, clerk } = clerkStub({ id: "user_a" }, true);
    await loadClerkAuth("k", () => clerk);
    const seen: (string | null)[] = [];
    subscribe((id) => seen.push(id));
    const fire = (user: U) => {
      state.user = user;
      state.listener?.({ user });
    };
    fire({ id: "user_a" });
    fire({ id: "user_b" });
    fire({ id: "user_b" });
    fire(null);
    expect(seen).toEqual(["user_b", null]);
  });

  it("1266-S3 clerk without addListener still announces sign-in and sign-out", async () => {
    const { clerk } = clerkStub(null, false);
    const auth = await loadClerkAuth("k", () => clerk);
    const seen: (string | null)[] = [];
    subscribe((id) => seen.push(id));
    await auth.sendEmailCode("c@example.com");
    await auth.verifyEmailCode("123");
    await auth.signOut();
    expect(seen).toEqual(["user_c", null]);
  });

  it("1266-S4 an unsubscribed subscriber is not called", async () => {
    const fn = vi.fn();
    subscribe(fn)();
    await fakeAuth().verifyEmailCode("1");
    expect(identity).toBeDefined();
    expect(fn).not.toHaveBeenCalled();
  });

  it("1266-S5 loadAuth remembers only the id", async () => {
    resetAuthForTests(async () => client("user_a"));
    await loadAuth();
    expect(remembered()).toBe("user_a");
    const stored = JSON.stringify([...store]);
    expect(stored).not.toContain("a@example.com");
    expect(stored).not.toContain("tok");
  });

  it("1266-S6 the remembered id is read synchronously from the device", () => {
    localStorage.setItem("account-id", "user_a");
    const fetcher = vi.spyOn(globalThis, "fetch");
    resetAuthForTests(() => new Promise<AuthClient>(() => {}));
    expect(remembered()).toBe("user_a");
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockRestore();
  });

  it("1266-S7 a failed load keeps the remembered id", async () => {
    localStorage.setItem("account-id", "user_a");
    resetAuthForTests(async () => {
      throw new Error("offline");
    });
    await expect(loadAuth()).rejects.toThrow("offline");
    expect(remembered()).toBe("user_a");
  });

  it("1266-S8 signing out clears the remembered id", async () => {
    localStorage.setItem("fake-auth", JSON.stringify({ email: "x@y.z" }));
    resetAuthForTests(async () => fakeAuth());
    const auth = await loadAuth();
    expect(remembered()).toBe("fake-user");
    await auth.signOut();
    expect(remembered()).toBeNull();
  });

  it("1266-S9 unusable storage gives null and does not throw", async () => {
    const deny = () => {
      throw new Error("denied");
    };
    vi.stubGlobal("localStorage", {
      getItem: deny,
      setItem: deny,
      removeItem: deny,
    });
    resetAuthForTests(async () => client("user_a"));
    expect(remembered()).toBeNull();
    await expect(loadAuth()).resolves.toBeDefined();
    expect(remembered()).toBeNull();
  });
});

it("1835-S1 Sign in with Google sends the test account's page to the return address once", async () => {
  store.set("fake-auth", "null");
  const assign = vi.fn();
  vi.stubGlobal("window", {
    location: {
      href: "https://app.test/",
      origin: "https://app.test",
      assign,
    },
    history: { replaceState: () => {} },
  });
  await fakeAuth().signInWithGoogle();
  expect(assign.mock.calls).toEqual([["/settings?sso=return"]]);
});

it("1835-S2 loading the return address signs the test account in and cleans the address once", async () => {
  store.set("fake-auth", "null");
  const replaceState = vi.fn();
  vi.stubGlobal("window", {
    location: {
      href: "https://app.test/settings?sso=return",
      origin: "https://app.test",
    },
    history: { replaceState },
  });
  const auth = fakeAuth();
  expect(auth.user()?.email).toBe("you@example.com");
  expect(replaceState.mock.calls).toEqual([[null, "", "/settings"]]);
});
