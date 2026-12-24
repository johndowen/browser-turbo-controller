import { reportCrash } from "./errorReporting.js";
import { signInError } from "./signInReport.js";

const AUTH_RELOAD_KEY = "turbo.authReload";

type RecoveryStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type RecoveryFacts = {
  online: () => boolean;
  riding: () => boolean;
  store: RecoveryStore;
  report: (error: unknown) => void;
  reload: () => Promise<never>;
};

let ridingNow = false;
export const setRidingForRecovery = (on: boolean): void => {
  ridingNow = on;
};

const never = (): Promise<never> => new Promise<never>(() => {});

const defaultRecoveryFacts = (): RecoveryFacts => ({
  online: () => navigator.onLine,
  riding: () => ridingNow,
  store: localStorage,
  report: (error) => reportCrash(signInError("download", error)),
  reload: () => {
    location.reload();
    return never();
  },
});

const attempt = <T>(run: () => T): { ok: true; value: T } | { ok: false } => {
  try {
    return { ok: true, value: run() };
  } catch {
    return { ok: false };
  }
};

export const recoverAuthLoad = async <T>(
  load: () => Promise<T>,
  facts: RecoveryFacts = defaultRecoveryFacts(),
): Promise<T> => {
  try {
    const value = await load();
    attempt(() => facts.store.removeItem(AUTH_RELOAD_KEY));
    return value;
  } catch (error) {
    if (!facts.online() || facts.riding()) throw error;
    const seen = attempt(() => facts.store.getItem(AUTH_RELOAD_KEY));
    if (!seen.ok) throw error;
    if (seen.value !== null) {
      facts.report(error);
      throw error;
    }
    if (!attempt(() => facts.store.setItem(AUTH_RELOAD_KEY, "1")).ok)
      throw error;
    facts.report(error);
    return facts.reload();
  }
};
