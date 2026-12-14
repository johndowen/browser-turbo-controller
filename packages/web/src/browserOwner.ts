import { rememberedAccountId } from "./accountIdentity.js";

const OWNER_KEY = "browser-owner";

const read = (): string | null => {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
};

export function areaFor(id: string): string | undefined {
  const owner = read();
  if (owner === null) {
    try {
      localStorage.setItem(OWNER_KEY, id);
    } catch {}
    return undefined;
  }
  return owner === id ? undefined : id;
}

export const rememberedArea = (): string | undefined => {
  const id = rememberedAccountId();
  return id === null ? undefined : areaFor(id);
};

export const browserOwner = (): string | null => read();
