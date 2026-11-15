import { Clerk } from "@clerk/clerk-js";
import type { AuthClient, AuthUser } from "./auth.js";

export const ACCOUNT_URL = "/settings?account=1";
export const RETURN_PARAM = "sso";
const FAILED = "Google sign-in did not finish. Try again.";

export async function loadClerkAuth(
  key: string,
  make: (key: string) => Clerk = (k) => new Clerk(k),
): Promise<AuthClient> {
  const clerk = make(key);
  await clerk.load();
  let notice: string | null = null;
  const here = new URL(window.location.href);
  if (here.searchParams.get(RETURN_PARAM) === "return") {
    window.history.replaceState(null, "", ACCOUNT_URL);
    try {
      await clerk.handleRedirectCallback(
        {
          signInFallbackRedirectUrl: ACCOUNT_URL,
          signUpFallbackRedirectUrl: ACCOUNT_URL,
          signInForceRedirectUrl: ACCOUNT_URL,
          signUpForceRedirectUrl: ACCOUNT_URL,
        },
        async () => {},
      );
    } catch {
      notice = FAILED;
    }
    if (!clerk.user) notice = FAILED;
  }
  let attempt: Awaited<
    ReturnType<NonNullable<typeof clerk.client>["signIn"]["create"]>
  > | null = null;
  const need = <T>(value: T | null | undefined, what: string): T => {
    if (value == null) throw new Error(what);
    return value;
  };
  return {
    notice: () => notice,
    user(): AuthUser | null {
      const u = clerk.user;
      if (!u) return null;
      return {
        id: u.id,
        name: u.fullName,
        email: u.primaryEmailAddress?.emailAddress ?? null,
      };
    },
    async signInWithGoogle() {
      const origin = window.location.origin;
      await clerk.client?.signIn.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: `${origin}${ACCOUNT_URL}&${RETURN_PARAM}=return`,
        redirectUrlComplete: `${origin}${ACCOUNT_URL}`,
      });
    },
    async sendEmailCode(email) {
      const signIn = need(clerk.client, "Sign-in is unavailable.").signIn;
      attempt = await signIn.create({ identifier: email });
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
      const result = await need(
        attempt,
        "Ask for a code first.",
      ).attemptFirstFactor({ strategy: "email_code", code });
      if (result.status !== "complete")
        throw new Error("That code did not work.");
      await clerk.setActive({ session: result.createdSessionId });
    },
    async signOut() {
      await clerk.signOut();
    },
    async token() {
      return (await clerk.session?.getToken()) ?? null;
    },
  };
}
