import { createClerkClient, verifyToken } from "@clerk/backend";

export interface Identity {
  readonly userId: string;
}
export interface Auth {
  verify(token: string): Promise<Identity | null>;
}

export const clerkAuth = (secretKey: string): Auth => ({
  async verify(token) {
    try {
      const claims = await verifyToken(token, { secretKey });
      return claims.sub ? { userId: claims.sub } : null;
    } catch {
      return null;
    }
  },
});

export const clerkOAuthAuth = (
  secretKey: string,
  verifyOAuth: (
    token: string,
  ) => Promise<{ subject: string; revoked: boolean; expired: boolean }> = (
    token,
  ) => createClerkClient({ secretKey }).idPOAuthAccessToken.verify(token),
): Auth => ({
  async verify(token) {
    try {
      const grant = await verifyOAuth(token);
      if (grant.revoked || grant.expired || !grant.subject) return null;
      return { userId: grant.subject };
    } catch {
      return null;
    }
  },
});
