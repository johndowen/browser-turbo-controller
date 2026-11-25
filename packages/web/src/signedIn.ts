import { accountEnabled, loadAuth } from "./auth.js";

export const isSignedIn = async (): Promise<boolean> => {
  if (!accountEnabled()) return false;
  try {
    return (await loadAuth()).user() !== null;
  } catch {
    return false;
  }
};
