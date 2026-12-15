import { useEffect, useState } from "react";
import { accountEnabled, loadAuth } from "./auth.js";
import { hasRememberedSession, offlineTokenSource } from "./offlineSession.js";

export type AuthState = "unknown" | "in" | "out";
export type TokenSource = () => Promise<string | null>;

export function useAccountAuth(): {
  token: TokenSource | null;
  auth: AuthState;
} {
  const [token, setToken] = useState<TokenSource | null>(null);
  const [auth, setAuth] = useState<AuthState>(
    accountEnabled() ? "unknown" : "out",
  );
  useEffect(() => {
    if (!accountEnabled()) return;
    void loadAuth()
      .then((a) => {
        if (a.user() !== null) {
          setToken(() => () => a.token());
          setAuth("in");
        } else setAuth("out");
      })
      .catch(() => {
        if (hasRememberedSession()) {
          setToken(() => offlineTokenSource);
          setAuth("in");
        } else setAuth("out");
      });
  }, []);
  return { token, auth };
}
