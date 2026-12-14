import { useEffect, useState } from "react";
import { SignInOptions } from "./AccountScreen.js";
import { onAccountChange, rememberedSessionValid } from "./accountIdentity.js";
import {
  type AuthClient,
  accountEnabled,
  loadAuth,
  rememberSession,
} from "./auth.js";
import { Button } from "./components.js";
import { PrivacyStatement } from "./PrivacyStatement.js";

export type Gate = "unknown" | "in" | "out";

const resolve = (): Promise<Gate> =>
  loadAuth().then(
    (auth) => (auth.user() !== null ? "in" : "out"),
    () => (rememberedSessionValid() ? "in" : "out"),
  );

export function useSignInGate(riding: boolean): {
  gate: Gate;
  signedIn: () => void;
} {
  const [gate, setGate] = useState<Gate>(accountEnabled() ? "unknown" : "in");
  useEffect(() => {
    if (!accountEnabled() || riding) return;
    let live = true;
    const check = () => void resolve().then((next) => live && setGate(next));
    check();
    const stop = onAccountChange(check);
    return () => {
      live = false;
      stop();
    };
  }, [riding]);
  return { gate, signedIn: () => setGate("in") };
}

type Loaded =
  | { state: "loading" }
  | { state: "unavailable" }
  | { state: "ready"; auth: AuthClient };

export function SignInScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const loading = loaded.state === "loading";
  useEffect(() => {
    if (!loading) return;
    let live = true;
    loadAuth().then(
      (auth) => live && setLoaded({ state: "ready", auth }),
      () => live && setLoaded({ state: "unavailable" }),
    );
    return () => {
      live = false;
    };
  }, [loading]);
  return (
    <main id="main" tabIndex={-1} className="app-main">
      <section aria-label="Sign in" className="welcome">
        <h2 className="dialog__title">Sign in</h2>
        <p>Build a Workout, ride it on your Turbo, and see your training.</p>
        <p>Sign in to open your Rides, Workouts and settings on this device.</p>
        {loaded.state === "loading" ? <p role="status">Loading…</p> : null}
        {loaded.state === "unavailable" ? (
          <>
            <p role="alert">
              The sign-in service cannot be reached right now. Check your
              connection.
            </p>
            <div className="form-actions">
              <Button onClick={() => setLoaded({ state: "loading" })}>
                Try again
              </Button>
            </div>
          </>
        ) : null}
        {loaded.state === "ready" ? (
          <SignInOptions
            auth={loaded.auth}
            onSignedIn={() => {
              rememberSession(loaded.auth);
              onSignedIn();
            }}
          />
        ) : null}
        <h3>Privacy</h3>
        <PrivacyStatement />
      </section>
    </main>
  );
}
