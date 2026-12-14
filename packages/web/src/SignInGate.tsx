import { type ReactNode, useCallback, useEffect, useState } from "react";
import { SignInOptions } from "./AccountScreen.js";
import { type AuthClient, accountEnabled, loadAuth } from "./auth.js";
import {
  decideGate,
  type GateState,
  isRideActive,
  onAccountChange,
  onRideActiveChange,
  recordSessionExpiry,
  storedSessionExpiry,
} from "./sessionGate.js";

export function SignInGate({ children }: { children: ReactNode }) {
  const enabled = accountEnabled();
  const [state, setState] = useState<GateState>(enabled ? "checking" : "in");
  const [auth, setAuth] = useState<AuthClient | null>(null);
  const [failed, setFailed] = useState(false);

  const check = useCallback(() => {
    setState("checking");
    loadAuth().then(
      (a) => {
        setAuth(a);
        const user = a.user();
        if (user)
          recordSessionExpiry(a.sessionExpiry?.() ?? storedSessionExpiry());
        else recordSessionExpiry(null);
        setState(
          decideGate({
            reachable: true,
            signedIn: user !== null,
            storedExpiry: null,
            now: Date.now(),
          }),
        );
      },
      () =>
        setState(
          decideGate({
            reachable: false,
            signedIn: false,
            storedExpiry: storedSessionExpiry(),
            now: Date.now(),
          }),
        ),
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

  if (!enabled || state === "in") return <>{children}</>;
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
            <button type="button" onClick={check}>
              Try again
            </button>
          </>
        ) : null}
        {state === "out" && auth ? (
          <>
            <p>
              Browser Turbo Controller turns your trainer and heart-rate strap
              into a smart-trainer workout: build Workouts, ride them and see
              your fitness.
            </p>
            <p>
              Your Rides and settings are kept in your account and in this
              browser. Nothing is shared with other sites. Sign in to continue.
            </p>
            {failed ? <p role="alert">Signing in failed. Try again.</p> : null}
            <SignInOptions
              auth={auth}
              onSignedIn={() => {
                setFailed(false);
                check();
              }}
            />
          </>
        ) : null}
      </section>
    </main>
  );
}
