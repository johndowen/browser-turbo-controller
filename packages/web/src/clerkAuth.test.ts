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
      signUp: {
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

type Session = { status: string } | null;
const world = (opts: { exists: boolean; session?: Session }) => {
  const s: { user: { id: string } | null; session: Session; sent: string } = {
    user: null,
    session: opts.session ?? null,
    sent: "",
  };
  const activate = () => {
    s.user = { id: "u1" };
    s.session = { status: "active" };
  };
  const noSession = (): string | null => null;
  const existsError = (): { code: string } | null =>
    opts.exists ? { code: "external_account_exists" } : null;
  const signUpObj = {
    verifications: {
      externalAccount: {
        error: existsError(),
      },
    },
    authenticateWithRedirect: vi.fn(async () => {
      s.sent = "google-signup";
    }),
    status: "missing_requirements",
    createdSessionId: noSession(),
    create: vi.fn(async (p: { transfer?: boolean; emailAddress?: string }) => {
      if (p.transfer) {
        signUpObj.status = "complete";
        signUpObj.createdSessionId = "sess";
      }
      return signUpObj;
    }),
    prepareEmailAddressVerification: vi.fn(async () => {
      s.sent = "signup";
    }),
    attemptEmailAddressVerification: vi.fn(
      async ({ code }: { code: string }) => ({
        status: code === "111111" ? "complete" : "missing_requirements",
        createdSessionId: "sess",
      }),
    ),
  };
  const signInObj = {
    firstFactorVerification: {
      status: opts.exists ? "verified" : "transferable",
    },
    supportedFirstFactors: [{ strategy: "email_code", emailAddressId: "e1" }],
    status: "needs_first_factor",
    createdSessionId: noSession(),
    authenticateWithRedirect: async () => {
      throw new Error("sign-in flow must not start Google");
    },
    create: vi.fn(async (p: { transfer?: boolean }) => {
      if (p.transfer) {
        signInObj.status = "complete";
        signInObj.createdSessionId = "sess";
        return signInObj;
      }
      if (!opts.exists)
        throw { errors: [{ code: "form_identifier_not_found" }] };
      return signInObj;
    }),
    prepareFirstFactor: vi.fn(async () => {
      s.sent = "signin";
    }),
    attemptFirstFactor: vi.fn(async () => ({
      status: "complete",
      createdSessionId: "sess",
    })),
  };
  const clerk = {
    load: async () => {},
    get user() {
      return s.user;
    },
    get session() {
      return s.session;
    },
    client: { signIn: signInObj, signUp: signUpObj },
    setActive: vi.fn(async () => activate()),
    handleRedirectCallback: vi.fn(async () => {
      if (!opts.exists) {
        signUpObj.status = "complete";
        signUpObj.createdSessionId = "sess";
        activate();
      }
    }),
  };
  return { clerk, s };
};

describe("account creation", () => {
  afterEach(() => at("/"));

  it("Google starts through the sign-up flow, never the sign-in flow", async () => {
    const { clerk, s } = world({ exists: false });
    const auth = await loadClerkAuth("pk", () => asClerk(clerk));
    await auth.signInWithGoogle();
    expect(s.sent).toBe("google-signup");
  });

  it("new Rider with Google gets an account and lands signed in", async () => {
    const { clerk } = world({ exists: false });
    at("/settings?account=1&sso=return");
    const auth = await loadClerkAuth("pk", () => asClerk(clerk));
    expect(auth.user()?.id).toBe("u1");
    expect(auth.notice?.()).toBeNull();
  });

  it("returning Rider with Google is handed to sign-in and lands signed in", async () => {
    const { clerk } = world({ exists: true });
    at("/settings?account=1&sso=return");
    const auth = await loadClerkAuth("pk", () => asClerk(clerk));
    expect(auth.user()?.id).toBe("u1");
  });

  it("new Rider with an emailed code gets an account and is signed in", async () => {
    const { clerk, s } = world({ exists: false });
    const auth = await loadClerkAuth("pk", () => asClerk(clerk));
    await auth.sendEmailCode("new@x.test");
    expect(s.sent).toBe("signup");
    await expect(auth.verifyEmailCode("000000")).rejects.toThrow();
    await auth.verifyEmailCode("111111");
    expect(auth.user()?.id).toBe("u1");
  });

  it("returning Rider with an emailed code is signed in", async () => {
    const { clerk, s } = world({ exists: true });
    const auth = await loadClerkAuth("pk", () => asClerk(clerk));
    await auth.sendEmailCode("old@x.test");
    expect(s.sent).toBe("signin");
    await auth.verifyEmailCode("123456");
    expect(auth.user()?.id).toBe("u1");
  });

  it.each(["expired", "revoked"])(
    "a %s session reads as signed out and signing in again works",
    async (status) => {
      const { clerk, s } = world({ exists: true, session: { status } });
      s.user = { id: "u1" };
      const auth = await loadClerkAuth("pk", () => asClerk(clerk));
      expect(auth.user()).toBeNull();
      await auth.sendEmailCode("old@x.test");
      await auth.verifyEmailCode("123456");
      expect(auth.user()?.id).toBe("u1");
    },
  );

  it("a failed new-Rider Google attempt shows the plain message", async () => {
    const { clerk } = world({ exists: false });
    clerk.handleRedirectCallback.mockRejectedValue(new Error("no"));
    clerk.client.signUp.create.mockRejectedValue(new Error("no"));
    at("/settings?account=1&sso=return");
    const auth = await loadClerkAuth("pk", () => asClerk(clerk));
    expect(auth.user()).toBeNull();
    expect(auth.notice?.()).toMatch(/did not finish/);
  });
});
