import { type ReactNode, useCallback, useEffect, useState } from "react";
import { SignInOptions } from "./AccountScreen.js";
import { onAccountChange } from "./accountIdentity.js";
import { type AuthClient, accountEnabled, loadAuth } from "./auth.js";
import { Button } from "./components.js";
import { hasRememberedSession } from "./offlineSession.js";
import {
  decideGate,
  type GateState,
  isRideActive,
  onRideActiveChange,
  recordSessionExpiry,
  storedSessionExpiry,
} from "./sessionGate.js";

export function SignInGate({ children }: { children: ReactNode }) {
  const enabled = accountEnabled();
  const [state, setState] = useState<GateState>(enabled ? "checking" : "in");
  const [auth, setAuth] = useState<AuthClient | null>(null);
  const [working, setWorking] = useState(false);

  const check = useCallback(() => {
    setState("checking");
    loadAuth().then(
      (a) => {
        setWorking(false);
        setAuth(a);
        const user = a.user();
        if (user) {
          recordSessionExpiry(a.sessionExpiry?.() ?? storedSessionExpiry());
        } else {
          recordSessionExpiry(null);
        }
        setState(
          decideGate({
            reachable: true,
            signedIn: user !== null,
            storedExpiry: null,
            now: Date.now(),
          }),
        );
      },
      () => {
        const next = decideGate({
          reachable: false,
          signedIn: false,
          storedExpiry: storedSessionExpiry(),
          now: Date.now(),
        });
        setWorking(next === "in" && hasRememberedSession());
        setState(next);
      },
    );
  }, []);

  useEffect(() => {
    if (!enabled) return;
    check();
  }, [enabled, check]);

  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      if (isRideActive()) return;
      setState((s) => {
        if (s !== "in" || !auth) return s;
        return auth.user() === null ? "out" : s;
      });
    };
    const offAccount = onAccountChange(sync);
    const offRide = onRideActiveChange(sync);
    return () => {
      offAccount();
      offRide();
    };
  }, [enabled, auth]);

  if (!enabled || state === "in")
    return (
      <>
        {working ? <p role="status">Working without a connection.</p> : null}
        {children}
      </>
    );
  return (
    <main id="main" tabIndex={-1} className="app-main">
      <section className="screen" aria-labelledby="signin-title">
        <h1 id="signin-title">Sign in</h1>
        {state === "checking" ? (
          <p role="status">Checking your sign-in…</p>
        ) : null}
        {state === "unreachable" ? (
          <>
            <p role="alert">Sign-in cannot be reached right now.</p>
            <Button variant="primary" onClick={check}>
              Try again
            </Button>
          </>
        ) : null}
        {state === "out" && auth ? (
          <>
            <p>
              Turns your trainer into Workouts to ride, and shows your fitness.
            </p>
            <p>
              Rides and settings stay in your account and this browser, never
              shared.
            </p>
            <SignInOptions auth={auth} onSignedIn={check} />
          </>
        ) : null}
      </section>
    </main>
  );
}
