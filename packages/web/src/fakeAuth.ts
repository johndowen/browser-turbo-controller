import type { AuthClient, AuthUser } from "./auth.js";

export const FAKE_AUTH_KEY = "fake-auth";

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

export const fakeAuth = (): AuthClient => ({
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
  },
  async token() {
    return read() ? "fake-token" : null;
  },
});
