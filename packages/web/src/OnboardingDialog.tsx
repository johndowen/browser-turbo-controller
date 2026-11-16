import type { Library } from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { SignInOptions } from "./AccountScreen.js";
import { type AuthClient, loadAuth } from "./auth.js";
import { Button, Dialog } from "./components.js";
import { useBack } from "./confirm.js";
import { SetupFlow } from "./SetupFlow.js";
import { WelcomeScreen } from "./WelcomeScreen.js";
import { type OnboardingStep, trapTab } from "./welcomeFlow.js";

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export function OnboardingDialog({
  library,
  step,
  onSetUp,
  onSignIn,
  onBackToWelcome,
  onSignedIn,
  onClose,
  onDone,
  load = loadAuth,
}: {
  library: Library;
  step: OnboardingStep;
  onSetUp: () => void;
  onSignIn: () => void;
  onBackToWelcome: () => void;
  onSignedIn: () => void;
  onClose: () => void;
  onDone: () => void;
  load?: () => Promise<AuthClient>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef(
    typeof document === "undefined" ? null : document.activeElement,
  );
  useBack(onClose);
  useEffect(() => {
    const before = opener.current;
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refocus when the step changes
  useEffect(() => {
    const el = box.current;
    if (!el || el.contains(document.activeElement)) return;
    el.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [step]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const active = document.activeElement;
    const target = trapTab(
      items,
      active instanceof HTMLElement ? active : null,
      e.shiftKey,
    );
    if (target) {
      e.preventDefault();
      target.focus();
    }
  };

  return (
    <Dialog
      label="Getting started"
      className="onboarding"
      boxRef={box}
      onBackdropClick={onClose}
      onKeyDown={onKeyDown}
    >
      <div className="onboarding__bar">
        <Button onClick={onClose}>Close</Button>
      </div>
      {step === "welcome" ? (
        <WelcomeScreen
          onSetUp={onSetUp}
          onLookAround={onClose}
          onSignIn={onSignIn}
        />
      ) : step === "signin" ? (
        <WelcomeSignIn
          load={load}
          onBack={onBackToWelcome}
          onSignedIn={onSignedIn}
        />
      ) : (
        <SetupFlow library={library} onDone={onDone} embedded />
      )}
    </Dialog>
  );
}

type Loaded =
  | { state: "loading" }
  | { state: "unavailable" }
  | { state: "ready"; auth: AuthClient };

function WelcomeSignIn({
  load,
  onBack,
  onSignedIn,
}: {
  load: () => Promise<AuthClient>;
  onBack: () => void;
  onSignedIn: () => void;
}) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const loading = loaded.state === "loading";
  useEffect(() => {
    if (!loading) return;
    let live = true;
    load().then(
      (auth) => live && setLoaded({ state: "ready", auth }),
      () => live && setLoaded({ state: "unavailable" }),
    );
    return () => {
      live = false;
    };
  }, [load, loading]);
  return (
    <section aria-label="Sign in" className="welcome">
      <h2 className="dialog__title">Sign in</h2>
      <p>Welcome back. Sign in to bring your settings to this device.</p>
      <p className="muted">
        Signing in is optional. Riding never needs it, or a network.
      </p>
      {loaded.state === "loading" ? <p role="status">Loading…</p> : null}
      {loaded.state === "unavailable" ? (
        <>
          <p role="alert">
            The sign-in service cannot be reached right now. Riding is not
            affected.
          </p>
          <div className="form-actions">
            <Button onClick={() => setLoaded({ state: "loading" })}>
              Try again
            </Button>
          </div>
        </>
      ) : null}
      {loaded.state === "ready" ? (
        <SignInOptions auth={loaded.auth} onSignedIn={onSignedIn} />
      ) : null}
      <div className="form-actions">
        <Button onClick={onBack}>Back</Button>
      </div>
    </section>
  );
}
