import { Clerk } from "@clerk/clerk-js";
import { accountAnnouncer } from "./accountIdentity.js";
import type { AuthClient, AuthUser } from "./auth.js";

const SETTINGS_URL = "/settings";
const RETURN_PARAM = "sso";
const FAILED = "Google sign-in did not finish. Try again.";

const isNotFound = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null || !("errors" in error))
    return false;
  const list: unknown = error.errors;
  return (
    Array.isArray(list) &&
    list.some(
      (e: unknown) =>
        typeof e === "object" &&
        e !== null &&
        "code" in e &&
        e.code === "form_identifier_not_found",
    )
  );
};

const reportsExisting = (clerk: Clerk): boolean =>
  clerk.client?.signUp.verifications?.externalAccount?.error?.code ===
  "external_account_exists";

const finishTransfer = async (clerk: Clerk): Promise<void> => {
  try {
    const client = clerk.client;
    if (!client) return;
    if (reportsExisting(clerk)) {
      const done = await client.signIn.create({ transfer: true });
      if (done.status === "complete" && done.createdSessionId)
        await clerk.setActive({ session: done.createdSessionId });
      return;
    }
    if (client.signIn.firstFactorVerification?.status === "transferable") {
      await client.signUp.create({ transfer: true });
    }
    const up = client.signUp;
    if (up.status === "complete" && up.createdSessionId)
      await clerk.setActive({ session: up.createdSessionId });
  } catch {}
};

export async function loadClerkAuth(
  key: string,
  make: (key: string) => Clerk = (k) => new Clerk(k),
): Promise<AuthClient> {
  const clerk = make(key);
  await clerk.load();
  let notice: string | null = null;
  const here = new URL(window.location.href);
  if (here.searchParams.get(RETURN_PARAM) === "return") {
    window.history.replaceState(null, "", SETTINGS_URL);
    try {
      await clerk.handleRedirectCallback(
        {
          signInFallbackRedirectUrl: SETTINGS_URL,
          signUpFallbackRedirectUrl: SETTINGS_URL,
          signInForceRedirectUrl: SETTINGS_URL,
          signUpForceRedirectUrl: SETTINGS_URL,
        },
        async () => {},
      );
    } catch {
      notice = FAILED;
    }
    if (!clerk.user) await finishTransfer(clerk);
    if (!clerk.user) notice = FAILED;
  }
  let attempt: Awaited<
    ReturnType<NonNullable<typeof clerk.client>["signIn"]["create"]>
  > | null = null;
  let signUpAttempt: Awaited<
    ReturnType<NonNullable<typeof clerk.client>["signUp"]["create"]>
  > | null = null;
  const need = <T>(value: T | null | undefined, what: string): T => {
    if (value == null) throw new Error(what);
    return value;
  };
  const currentId = (): string | null => {
    const u = clerk.user;
    if (!u) return null;
    const status = clerk.session?.status;
    return status && status !== "active" ? null : u.id;
  };
  const announce = accountAnnouncer(currentId());
  clerk.addListener?.(() => announce(currentId()));
  return {
    notice: () => notice,
    sessionExpiry: () => clerk.session?.expireAt?.getTime() ?? null,
    user(): AuthUser | null {
      const u = clerk.user;
      if (!u) return null;
      const status = clerk.session?.status;
      if (status && status !== "active") return null;
      return {
        id: u.id,
        name: u.fullName,
        email: u.primaryEmailAddress?.emailAddress ?? null,
      };
    },
    async signInWithGoogle() {
      const origin = window.location.origin;
      await clerk.client?.signUp.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: `${origin}${SETTINGS_URL}?${RETURN_PARAM}=return`,
        redirectUrlComplete: `${origin}${SETTINGS_URL}`,
      });
    },
    async sendEmailCode(email) {
      const client = need(clerk.client, "Sign-in is unavailable.");
      attempt = null;
      signUpAttempt = null;
      try {
        attempt = await client.signIn.create({ identifier: email });
      } catch (error) {
        if (!isNotFound(error)) throw error;
        signUpAttempt = await client.signUp.create({ emailAddress: email });
        await signUpAttempt.prepareEmailAddressVerification({
          strategy: "email_code",
        });
        return;
      }
      const factor = attempt.supportedFirstFactors?.find(
        (f) => f.strategy === "email_code",
      );
      if (!factor || !("emailAddressId" in factor))
        throw new Error("Emailed codes are not available for this address.");
      await attempt.prepareFirstFactor({
        strategy: "email_code",
        emailAddressId: factor.emailAddressId,
      });
    },
    async verifyEmailCode(code) {
      if (signUpAttempt) {
        const made = await signUpAttempt.attemptEmailAddressVerification({
          code,
        });
        if (made.status !== "complete")
          throw new Error("That code did not work.");
        await clerk.setActive({ session: made.createdSessionId });
        announce(currentId());
        return;
      }
      const result = await need(
        attempt,
        "Ask for a code first.",
      ).attemptFirstFactor({ strategy: "email_code", code });
      if (result.status !== "complete")
        throw new Error("That code did not work.");
      await clerk.setActive({ session: result.createdSessionId });
      announce(currentId());
    },
    async signOut() {
      await clerk.signOut();
      announce(currentId());
    },
    async token() {
      return (await clerk.session?.getToken()) ?? null;
    },
  };
}
