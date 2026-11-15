import type { Clerk } from "@clerk/clerk-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadClerkAuth } from "./clerkAuth.js";

const isClerk = (value: unknown): value is Clerk => true;

const fakeClerk = (approved: boolean) => {
  const state: { user: { id: string } | null; started: string } = {
    user: null,
    started: "",
  };
  const clerk = {
    load: async () => {},
    get user() {
      return state.user;
    },
    client: {
      signIn: {
        authenticateWithRedirect: async (p: { redirectUrl: string }) => {
          state.started = p.redirectUrl;
        },
      },
    },
    handleRedirectCallback: vi.fn(async () => {
      if (!approved) throw new Error("cancelled");
      state.user = { id: "u1" };
    }),
  };
  return { clerk, state };
};

const asClerk = (value: unknown): Clerk => {
  if (!isClerk(value)) throw new Error("not a clerk");
  return value;
};

let current = new URL("https://app.test/");
const at = (url: string) => {
  current = new URL(url, "https://app.test");
};
vi.stubGlobal("window", {
  location: {
    get href() {
      return current.href;
    },
    get origin() {
      return current.origin;
    },
    get search() {
      return current.search;
    },
  },
  history: { replaceState: (_s: unknown, _t: string, url: string) => at(url) },
});

describe("Google sign-in return", () => {
  afterEach(() => at("/"));

  it("completes the attempt on the return page so the Rider is signed in", async () => {
    const { clerk, state } = fakeClerk(true);
    at("/");
    const first = await loadClerkAuth("pk", () => asClerk(clerk));
    await first.signInWithGoogle();
    expect(first.user()).toBeNull();
    const returnUrl = new URL(state.started);
    at(returnUrl.pathname + returnUrl.search);
    const back = await loadClerkAuth("pk", () => asClerk(clerk));
    expect(clerk.handleRedirectCallback).toHaveBeenCalledOnce();
    expect(back.user()?.id).toBe("u1");
    expect(back.notice?.()).toBeNull();
    expect(current.search).toBe("?account=1");
  });

  it("returns a short message when sign-in fails or is cancelled", async () => {
    const { clerk } = fakeClerk(false);
    at("/settings?account=1&sso=return");
    const back = await loadClerkAuth("pk", () => asClerk(clerk));
    expect(back.user()).toBeNull();
    expect(back.notice?.()).toMatch(/did not finish/);
  });

  it("does nothing special on an ordinary start", async () => {
    const { clerk } = fakeClerk(true);
    at("/");
    await loadClerkAuth("pk", () => asClerk(clerk));
    expect(clerk.handleRedirectCallback).not.toHaveBeenCalled();
  });
});
