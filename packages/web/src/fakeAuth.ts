import type { AuthClient, AuthUser } from "./auth.js";

const FAKE_AUTH_KEY = "fake-auth";

const read = (): AuthUser | null => {
  const raw = localStorage.getItem(FAKE_AUTH_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const email = "email" in parsed ? parsed.email : null;
    return {
      id: "fake-user",
      name: null,
      email: typeof email === "string" ? email : null,
    };
  } catch {
    return null;
  }
};

const TOKEN_TTL_MS = 60_000;

export const fakeAuth = (clock: () => number = Date.now): AuthClient => {
  let issued = 0;
  let current: { value: string; expires: number } | null = null;
  return {
    user: read,
    async signInWithGoogle() {},
    async sendEmailCode() {},
    async verifyEmailCode() {
      localStorage.setItem(
        FAKE_AUTH_KEY,
        JSON.stringify({ email: "you@example.com" }),
      );
    },
    async signOut() {
      localStorage.removeItem(FAKE_AUTH_KEY);
      current = null;
    },
    async token() {
      if (!read()) return null;
      const now = clock();
      if (!current || now >= current.expires) {
        issued += 1;
        current = {
          value: `fake-token-${issued}`,
          expires: now + TOKEN_TTL_MS,
        };
      }
      return current.value;
    },
  };
};
