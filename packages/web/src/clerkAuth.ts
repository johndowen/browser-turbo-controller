import { Clerk } from "@clerk/clerk-js";
import type { AuthClient, AuthUser } from "./auth.js";

export async function loadClerkAuth(key: string): Promise<AuthClient> {
  const clerk = new Clerk(key);
  await clerk.load();
  let attempt: Awaited<
    ReturnType<NonNullable<typeof clerk.client>["signIn"]["create"]>
  > | null = null;
  const need = <T>(value: T | null | undefined, what: string): T => {
    if (value == null) throw new Error(what);
    return value;
  };
  return {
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
      const url = `${window.location.origin}/settings?account=1`;
      await clerk.client?.signIn.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: url,
        redirectUrlComplete: url,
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
