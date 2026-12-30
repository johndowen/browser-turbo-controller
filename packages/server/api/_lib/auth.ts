import { createClerkClient, verifyToken } from "@clerk/backend";

export interface Identity {
  readonly userId: string;
  readonly clientId?: string;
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
  verifyOAuth: (token: string) => Promise<{
    subject: string;
    revoked: boolean;
    expired: boolean;
    clientId?: string;
  }> = (token) =>
    createClerkClient({ secretKey }).idPOAuthAccessToken.verify(token),
): Auth => ({
  async verify(token) {
    try {
      const grant = await verifyOAuth(token);
      if (grant.revoked || grant.expired || !grant.subject) return null;
      return grant.clientId
        ? { userId: grant.subject, clientId: grant.clientId }
        : { userId: grant.subject };
    } catch {
      return null;
    }
  },
});

export const clerkAppName =
  (
    secretKey: string,
    list: (query: { nameQuery: string }) => Promise<{
      data: { clientId: string; name: string }[];
    }> = (query) =>
      createClerkClient({ secretKey }).oauthApplications.list(query),
  ) =>
  async (clientId: string): Promise<string> => {
    try {
      const found = await list({ nameQuery: clientId });
      return found.data.find((a) => a.clientId === clientId)?.name.trim() ?? "";
    } catch {
      return "";
    }
  };
