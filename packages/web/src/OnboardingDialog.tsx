import type { Library } from "@turbo/core";
import { useEffect, useRef } from "react";
import { useBack } from "./confirm.js";
import { SetupFlow } from "./SetupFlow.js";
import { WelcomeScreen } from "./WelcomeScreen.js";
import { type OnboardingStep, trapTab } from "./welcomeFlow.js";

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Onboarding as a popup over Home. Close, Escape and a click outside all close
 * it; focus moves in, stays in, and returns to where it came from.
 */
export function OnboardingDialog({
  library,
  step,
  onSetUp,
  onClose,
  onDone,
}: {
  library: Library;
  step: OnboardingStep;
  onSetUp: () => void;
  onClose: () => void;
  onDone: () => void;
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
  // Move focus in on open, and again if a step change dropped it outside.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refocus when the step changes
  useEffect(() => {
    const el = box.current;
    if (!el || el.contains(document.activeElement)) return;
    el.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [step]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const target = trapTab(
      items,
      document.activeElement as HTMLElement,
      e.shiftKey,
    );
    if (target) {
      e.preventDefault();
      target.focus();
    }
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the popup through useBack
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop click is a pointer shortcut for Close
    <div
      className="dialog-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: Tab trap for the dialog */}
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label="Getting started"
        className="dialog onboarding"
        onKeyDown={onKeyDown}
      >
        <div className="onboarding__bar">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        {step === "welcome" ? (
          <WelcomeScreen onSetUp={onSetUp} onLookAround={onClose} />
        ) : (
          <SetupFlow library={library} onDone={onDone} embedded />
        )}
      </div>
    </div>
  );
}
