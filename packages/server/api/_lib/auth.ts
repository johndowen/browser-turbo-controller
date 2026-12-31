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
    fetcher: typeof fetch = fetch,
  ) =>
  async (clientId: string): Promise<string> => {
    try {
      const address = URL.canParse(clientId) ? new URL(clientId) : null;
      if (address?.protocol === "https:") {
        const site = address.hostname.replace(/^www\./, "");
        try {
          const res = await fetcher(clientId, {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(3000),
          });
          if (!res.ok) return site;
          const body: unknown = await res.json();
          const published =
            typeof body === "object" && body !== null && "client_name" in body
              ? body.client_name
              : null;
          const name = typeof published === "string" ? published.trim() : "";
          return name.length >= 1 && name.length <= 80 ? name : site;
        } catch {
          return site;
        }
      }
      const found = await list({ nameQuery: clientId });
      return found.data.find((a) => a.clientId === clientId)?.name.trim() ?? "";
    } catch {
      return "";
    }
  };
