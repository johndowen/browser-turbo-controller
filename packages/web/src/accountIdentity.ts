const KEY = "account-id";
const EXPIRY_KEY = "account-session-expiry";
const SESSION_FALLBACK_MS = 60 * 60 * 1000;

type Subscriber = (id: string | null) => void;
const subscribers = new Set<Subscriber>();

export const onAccountChange = (fn: Subscriber): (() => void) => {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
};

export const rememberedAccountId = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const rememberAccountId = (id: string | null): void => {
  try {
    if (id === null) {
      localStorage.removeItem(KEY);
      localStorage.removeItem(EXPIRY_KEY);
    } else localStorage.setItem(KEY, id);
  } catch {}
};

export const accountAnnouncer = (
  initial: string | null,
): ((id: string | null) => void) => {
  let last = initial;
  return (id) => {
    if (id === last) return;
    last = id;
    rememberAccountId(id);
    for (const fn of [...subscribers]) fn(id);
  };
};

export const rememberSessionExpiry = (
  expiry: number | null,
  now: number = Date.now(),
): void => {
  try {
    localStorage.setItem(
      EXPIRY_KEY,
      String(expiry ?? now + SESSION_FALLBACK_MS),
    );
  } catch {}
};

export const rememberedSessionValid = (now: number = Date.now()): boolean => {
  try {
    const expiry = Number(localStorage.getItem(EXPIRY_KEY));
    return (
      rememberedAccountId() !== null && Number.isFinite(expiry) && expiry > now
    );
  } catch {
    return false;
  }
};
