import { useEffect, useRef, useState } from "react";
import { Button, Dialog } from "./components.js";
import { STEP_DAY_EVENT } from "./stepDayEvent.js";

const backHandlers: Array<() => void> = [];

export function useBack(handler: () => void, enabled = true) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const entry = () => latest.current();
    backHandlers.push(entry);
    return () => {
      const at = backHandlers.lastIndexOf(entry);
      if (at >= 0) backHandlers.splice(at, 1);
    };
  }, [enabled]);
}

export function useBrowserBack(handler: () => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    history.pushState({ guard: true }, "");
    const onPop = () => {
      history.pushState({ guard: true }, "");
      latest.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
}

export function goBack() {
  backHandlers[backHandlers.length - 1]?.();
}

export function startKeyboard(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") {
      e.preventDefault();
      goBack();
      return;
    }
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.hasAttribute("data-steps-days")
    ) {
      e.preventDefault();
      active.dispatchEvent(
        new CustomEvent(STEP_DAY_EVENT, {
          detail: e.key === "ArrowLeft" ? -1 : 1,
        }),
      );
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}

type Ask = { message: string; resolve: (ok: boolean) => void };
let showAsk: ((ask: Ask | null) => void) | null = null;

export function askConfirm(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (showAsk) showAsk({ message, resolve });
    else resolve(window.confirm(message));
  });
}

export function ConfirmHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => {
    showAsk = setAsk;
    return () => {
      showAsk = null;
    };
  }, []);
  return ask ? (
    <ConfirmDialog
      message={ask.message}
      onAnswer={(ok) => {
        setAsk(null);
        ask.resolve(ok);
      }}
    />
  ) : null;
}

function ConfirmDialog({
  message,
  onAnswer,
}: {
  message: string;
  onAnswer: (ok: boolean) => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const opener = useRef(document.activeElement);
  useBack(() => onAnswer(false));
  useEffect(() => {
    cancel.current?.focus();
    const before = opener.current;
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);
  return (
    <Dialog label="Confirm">
      <p className="dialog__message">{message}</p>
      <div className="dialog__actions">
        <Button ref={cancel} onClick={() => onAnswer(false)}>
          Cancel
        </Button>
        <Button onClick={() => onAnswer(true)}>OK</Button>
      </div>
    </Dialog>
  );
}
