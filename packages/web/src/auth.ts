import { rememberAccountId, rememberSessionExpiry } from "./accountIdentity.js";

export interface AuthUser {
  readonly id: string;
  readonly name: string | null;
  readonly email: string | null;
}
export interface AuthClient {
  user(): AuthUser | null;
  sessionExpiry?(): number | null;
  notice?(): string | null;
  signInWithGoogle(): Promise<void>;
  sendEmailCode(email: string): Promise<void>;
  verifyEmailCode(code: string): Promise<void>;
  signOut(): Promise<void>;
  token(): Promise<string | null>;
}

const publishableKey = (): string => {
  const key: unknown = import.meta.env?.VITE_CLERK_PUBLISHABLE_KEY;
  return typeof key === "string" ? key : "";
};
export const accountEnabled = (): boolean => publishableKey() !== "";
const TEST_KEYS = ["pk_test_e2e", "pk_test_shots"];
const fakeAuthRequested = (): boolean => {
  try {
    return localStorage.getItem("fake-auth") !== null;
  } catch {
    return false;
  }
};
const buildAuth = async (): Promise<AuthClient> => {
  if (TEST_KEYS.includes(publishableKey()) && fakeAuthRequested()) {
    const { fakeAuth } = await import("./fakeAuth.js");
    return fakeAuth();
  }
  const { loadClerkAuth } = await import("./clerkAuth.js");
  return loadClerkAuth(publishableKey());
};

export const rememberSession = (client: AuthClient): void => {
  const id = client.user()?.id ?? null;
  rememberAccountId(id);
  if (id !== null) rememberSessionExpiry(client.sessionExpiry?.() ?? null);
};

let build: () => Promise<AuthClient> = buildAuth;
let shared: Promise<AuthClient> | null = null;

export const loadAuth = (): Promise<AuthClient> => {
  if (shared) return shared;
  const made = build().then((client) => {
    rememberSession(client);
    return client;
  });
  shared = made;
  made.catch(() => {
    if (shared === made) shared = null;
  });
  return made;
};

export const resetAuthForTests = (loader?: () => Promise<AuthClient>): void => {
  shared = null;
  build = loader ?? buildAuth;
};

export interface WhoAmI {
  readonly userId: string;
}
export const fetchWhoAmI = async (
  auth: AuthClient,
  fetcher: typeof fetch = fetch,
): Promise<WhoAmI | null> => {
  try {
    const token = await auth.token();
    if (!token) return null;
    const response = await fetcher("/api/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "userId" in body &&
      typeof body.userId === "string"
    )
      return { userId: body.userId };
    return null;
  } catch {
    return null;
  }
};

export const deleteAccountData = async (
  auth: AuthClient,
  fetcher: typeof fetch = fetch,
): Promise<void> => {
  const token = await auth.token();
  if (!token) throw new Error("Sign in again to delete your account.");
  let response: Response;
  try {
    response = await fetcher("/api/account", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error("Your data could not be deleted. Check your connection.");
  }
  if (!response.ok)
    throw new Error("Your data could not be deleted. Try again.");
};
