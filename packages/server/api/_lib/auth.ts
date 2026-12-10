import { verifyToken } from "@clerk/backend";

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
