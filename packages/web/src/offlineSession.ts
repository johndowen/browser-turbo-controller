import { rememberedAccountId } from "./accountIdentity.js";
import { storedSessionExpiry } from "./sessionGate.js";

export const OFFLINE_LABEL = "your account";

export const hasRememberedSession = (now: number = Date.now()): boolean => {
  const expiry = storedSessionExpiry();
  return rememberedAccountId() !== null && expiry !== null && expiry > now;
};

export const offlineTokenSource = (): Promise<string | null> =>
  Promise.resolve(null);
