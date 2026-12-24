import { accountAnnouncer } from "./accountIdentity.js";
import type { AuthClient, AuthUser } from "./auth.js";
import { GOOGLE_RETURN_PATH, takeGoogleReturn } from "./googleReturn.js";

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

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_TTL_MS = 60_000;

export const fakeAuth = (clock: () => number = Date.now): AuthClient => {
  const writeSignIn = () =>
    localStorage.setItem(
      FAKE_AUTH_KEY,
      JSON.stringify({
        email: "you@example.com",
        expires: clock() + SESSION_MS,
      }),
    );
  if (takeGoogleReturn()) writeSignIn();
  const announce = accountAnnouncer(read()?.id ?? null);
  let issued = 0;
  let current: { value: string; expires: number } | null = null;
  return {
    user: read,
    sessionExpiry: () => {
      const raw = localStorage.getItem(FAKE_AUTH_KEY);
      if (!raw) return null;
      try {
        const p: unknown = JSON.parse(raw);
        const e =
          typeof p === "object" && p !== null && "expires" in p
            ? p.expires
            : null;
        return typeof e === "number" ? e : clock() + SESSION_MS;
      } catch {
        return null;
      }
    },
    async signInWithGoogle() {
      window.location.assign(GOOGLE_RETURN_PATH);
    },
    async sendEmailCode() {},
    async verifyEmailCode() {
      writeSignIn();
      announce(read()?.id ?? null);
    },
    async signOut() {
      localStorage.removeItem(FAKE_AUTH_KEY);
      current = null;
      announce(null);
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
