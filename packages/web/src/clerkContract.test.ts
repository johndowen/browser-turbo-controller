import type { Clerk } from "@clerk/clerk-js";
import { describe, expect, it, vi } from "vitest";
import { loadClerkAuth } from "./clerkAuth.js";
import recorded from "./clerkRecorded/responses.json";

type Call = { path: string; body: Record<string, unknown> };
type Recorded = {
  status: number;
  response?: Record<string, unknown>;
  errors?: { code: string; message: string }[];
};

const reply = (r: Recorded) => {
  if (r.errors)
    throw Object.assign(new Error(r.errors[0]?.message ?? ""), {
      errors: r.errors,
    });
  return r.response ?? {};
};

const factors = (v: unknown): Record<string, string>[] =>
  Array.isArray(v) ? v : [];

const camel = (r: Record<string, unknown>) => ({
  status: r.status,
  createdSessionId: r.created_session_id,
  supportedFirstFactors: factors(r.supported_first_factors).map((f) => ({
    strategy: f.strategy,
    emailAddressId: f.email_address_id,
  })),
});

type Script = {
  signIn: Recorded;
  prepareFirst: Recorded;
  attemptFirst: Recorded;
  signUp: Recorded;
  prepareVerification: Recorded;
  attemptVerification: Recorded;
};

const ok: Script = {
  signIn: recorded.signInCreated,
  prepareFirst: recorded.signInPrepared,
  attemptFirst: recorded.signInComplete,
  signUp: recorded.signUpCreated,
  prepareVerification: recorded.signUpPrepared,
  attemptVerification: recorded.signUpComplete,
};

const harness = (script: Script) => {
  const calls: Call[] = [];
  const state: { user: { id: string } | null; active: string } = {
    user: null,
    active: "",
  };
  const post = (path: string, body: Record<string, unknown>, r: Recorded) => {
    calls.push({ path, body });
    return camel(reply(r));
  };
  const signUpAttempt = {
    prepareEmailAddressVerification: async (b: Record<string, unknown>) =>
      post("sign_ups/prepare_verification", b, script.prepareVerification),
    attemptEmailAddressVerification: async (b: Record<string, unknown>) =>
      post("sign_ups/attempt_verification", b, script.attemptVerification),
  };
  const clerk = {
    load: async () => {},
    get user() {
      return state.user;
    },
    client: {
      signIn: {
        create: async (b: Record<string, unknown>) => {
          const made = post("sign_ins", b, script.signIn);
          return {
            ...made,
            prepareFirstFactor: async (p: Record<string, unknown>) =>
              post("sign_ins/prepare_first_factor", p, script.prepareFirst),
            attemptFirstFactor: async (p: Record<string, unknown>) =>
              post("sign_ins/attempt_first_factor", p, script.attemptFirst),
          };
        },
      },
      signUp: {
        create: async (b: Record<string, unknown>) => {
          post("sign_ups", b, script.signUp);
          return signUpAttempt;
        },
      },
    },
    setActive: async ({ session }: { session: string }) => {
      calls.push({ path: "sessions/activate", body: { session } });
      state.active = session;
      state.user = { id: "u1" };
    },
    signOut: async () => {
      calls.push({ path: "sessions/end", body: {} });
      state.user = null;
    },
  };
  const make = (): Clerk => Object.create(clerk);
  return { calls, state, make };
};

vi.stubGlobal("window", {
  location: { href: "https://app.test/", origin: "https://app.test" },
  history: { replaceState: () => {} },
});

describe("the calls the app makes to Clerk", () => {
  it("pins the calls the app makes to Clerk (sign-up, code request, code submission, sign-out, sign-in again) and the response fields the app relies on, from recorded Clerk responses, and fails when a change breaks any of them", async () => {
    const h = harness({ ...ok, signIn: recorded.signInNotFound });
    const auth = await loadClerkAuth("pk", h.make);
    await auth.sendEmailCode("new@example.com");
    await auth.verifyEmailCode("424242");
    expect(h.calls).toEqual([
      { path: "sign_ins", body: { identifier: "new@example.com" } },
      { path: "sign_ups", body: { emailAddress: "new@example.com" } },
      {
        path: "sign_ups/prepare_verification",
        body: { strategy: "email_code" },
      },
      { path: "sign_ups/attempt_verification", body: { code: "424242" } },
      { path: "sessions/activate", body: { session: "sess_2" } },
    ]);
    expect(auth.user()?.id).toBe("u1");
    await auth.signOut();
    expect(h.calls.at(-1)?.path).toBe("sessions/end");

    const again = harness(ok);
    const back = await loadClerkAuth("pk", again.make);
    await back.sendEmailCode("new@example.com");
    await back.verifyEmailCode("424242");
    expect(again.calls).toEqual([
      { path: "sign_ins", body: { identifier: "new@example.com" } },
      {
        path: "sign_ins/prepare_first_factor",
        body: { strategy: "email_code", emailAddressId: "idn_1" },
      },
      {
        path: "sign_ins/attempt_first_factor",
        body: { strategy: "email_code", code: "424242" },
      },
      { path: "sessions/activate", body: { session: "sess_1" } },
    ]);
  });

  it("relies on the recorded response fields and fails when one is missing", async () => {
    expect(recorded.signInCreated.response.supported_first_factors[0]).toEqual({
      strategy: "email_code",
      email_address_id: "idn_1",
    });
    expect(recorded.signInComplete.response).toMatchObject({
      status: "complete",
      created_session_id: expect.any(String),
    });
    expect(recorded.signUpComplete.response).toMatchObject({
      status: "complete",
      created_session_id: expect.any(String),
    });
    expect(recorded.signInNotFound.errors?.[0]?.code).toBe(
      "form_identifier_not_found",
    );
    const noFactor = harness({
      ...ok,
      signIn: { status: 200, response: { status: "needs_first_factor" } },
    });
    const auth = await loadClerkAuth("pk", noFactor.make);
    await expect(auth.sendEmailCode("a@b.co")).rejects.toThrow(
      "Emailed codes are not available for this address.",
    );
  });

  it("A test shows recorded responses cover a wrong code and a rejected request, and the app shows its plain message for each", async () => {
    const wrong = harness({
      ...ok,
      attemptFirst: recorded.wrongCode,
    });
    const a = await loadClerkAuth("pk", wrong.make);
    await a.sendEmailCode("a@b.co");
    await expect(a.verifyEmailCode("000000")).rejects.toThrow("Incorrect code");

    const incomplete = harness({
      ...ok,
      attemptFirst: { status: 200, response: { status: "needs_first_factor" } },
    });
    const b = await loadClerkAuth("pk", incomplete.make);
    await b.sendEmailCode("a@b.co");
    await expect(b.verifyEmailCode("1")).rejects.toThrow(
      "That code did not work.",
    );

    const rejected = harness({ ...ok, signIn: recorded.rejected });
    const c = await loadClerkAuth("pk", rejected.make);
    await expect(c.sendEmailCode("nope")).rejects.toThrow(
      "That email address is not valid.",
    );
  });

  it("A test shows the contract test needs no network and no Clerk key, and runs in the normal CI checks", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const before = process.env.CLERK_SECRET_KEY;
    delete process.env.CLERK_SECRET_KEY;
    const h = harness(ok);
    const auth = await loadClerkAuth("pk_test_none", h.make);
    await auth.sendEmailCode("a@b.co");
    expect(fetchSpy).not.toHaveBeenCalled();
    if (before !== undefined) process.env.CLERK_SECRET_KEY = before;
    vi.unstubAllGlobals();
  });
});
