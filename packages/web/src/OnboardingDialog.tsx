import type { Library, RiderEntry } from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { SignInOptions } from "./AccountScreen.js";
import { type AuthClient, loadAuth } from "./auth.js";
import { Button, Dialog } from "./components.js";
import { useBack } from "./confirm.js";
import { SetupFlow, setupBaseline, todayText } from "./SetupFlow.js";
import { setupChanges, useSetupAccountSaveIfProvided } from "./setupAccount.js";
import { WelcomeScreen } from "./WelcomeScreen.js";
import { FOCUSABLE, type OnboardingStep, trapTab } from "./welcomeFlow.js";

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
  loadAccount,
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
  loadAccount?: Parameters<typeof useSetupAccountSaveIfProvided>[0];
}) {
  const [unsaved, setUnsaved] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef(
    typeof document === "undefined" ? null : document.activeElement,
  );
  const draft = useRef<Required<RiderEntry> | null>(null);
  const sendToAccount = useSetupAccountSaveIfProvided(loadAccount);
  const leave = () => {
    const entry = draft.current;
    if (step !== "setup" || !entry) return onClose();
    void sendToAccount(
      setupChanges(entry, setupBaseline(library), todayText()),
    ).then((sent) => (sent ? onClose() : setUnsaved(true)));
  };
  useBack(leave);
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
      onBackdropClick={leave}
      onKeyDown={onKeyDown}
    >
      <div className="onboarding__bar">
        <Button onClick={leave}>Close</Button>
      </div>
      {unsaved ? (
        <div className="form-actions">
          <p role="alert">The values you have entered could not be saved.</p>
          <Button onClick={leave}>Try again</Button>
          <Button onClick={onClose}>Close without saving</Button>
        </div>
      ) : null}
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
        <SetupFlow library={library} onDone={onDone} embedded draft={draft} />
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
        Your Rides stay in your account and this browser, never shared.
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
