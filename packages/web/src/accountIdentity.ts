const KEY = "account-id";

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
    if (id === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, id);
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
