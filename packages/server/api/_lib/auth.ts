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

const publishedName = async (
  address: string,
  fetcher: typeof fetch,
): Promise<string> => {
  try {
    const res = await fetcher(address, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return "";
    const body: unknown = await res.json();
    if (typeof body !== "object" || body === null || !("client_name" in body)) {
      return "";
    }
    const name =
      typeof body.client_name === "string" ? body.client_name.trim() : "";
    return name.length <= 80 ? name : "";
  } catch {
    return "";
  }
};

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
        return (await publishedName(clientId, fetcher)) || site;
      }
      const found = await list({ nameQuery: clientId });
      return found.data.find((a) => a.clientId === clientId)?.name.trim() ?? "";
    } catch {
      return "";
    }
  };
