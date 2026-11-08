// biome-ignore-all lint/complexity/useOptionalChain: existing explicit checks; separate cleanup
// biome-ignore-all lint/suspicious/useIterableCallbackReturn: callback return value intentionally unused; separate cleanup
import {
  type ActionResult,
  createRemote,
  type GamepadSnapshot,
  isRideControl,
  type RemoteInput,
  type Ride,
  rideRemote,
} from "@turbo/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type Direction, pickNext } from "./spatialFocus.js";
import { STEP_DAY_EVENT } from "./stepDayEvent.js";

const FOCUSABLE =
  'button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';

// Back handlers, innermost (most recently mounted) last.
const backHandlers: Array<() => void> = [];

/** Register what Back does while this component is mounted: close a dialog or return to the previous screen. */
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

// The Ride the Remote controls while the Ride screen is open and a Ride is under way.
let rideControl: {
  handle: (input: RemoteInput, repeat: boolean) => void;
} | null = null;

/**
 * While mounted with a Ride, the Remote controls it: Start toggles Paused,
 * d-pad up/down or RB/LB change Intensity. Up and down no longer move focus, so
 * left and right step through the controls in page order instead.
 */
export function useRideRemote(
  ride: Ride | null,
  report: (result: ActionResult) => void,
) {
  const latest = useRef(report);
  latest.current = report;
  useEffect(() => {
    if (!ride) return;
    const remote = rideRemote(ride);
    const entry = {
      handle: (input: RemoteInput, repeat: boolean) => {
        const result = remote.handle(input, repeat);
        if (result) latest.current(result);
      },
    };
    rideControl = entry;
    return () => {
      if (rideControl === entry) rideControl = null;
    };
  }, [ride]);
}

function step(offset: 1 | -1) {
  const all = candidates();
  const at =
    document.activeElement instanceof HTMLElement
      ? all.indexOf(document.activeElement)
      : -1;
  const target = at < 0 ? all[0] : all[(at + offset + all.length) % all.length];
  target?.focus();
  target?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function candidates(): HTMLElement[] {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  const root = dialog ?? document;
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => {
      if (
        el.matches(":disabled") ||
        (el instanceof HTMLInputElement && el.type === "hidden")
      )
        return false;
      if (el.closest("[inert]")) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    },
  );
}

function move(direction: Direction) {
  const all = candidates();
  const active =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  if (!active || !all.includes(active)) {
    all[0]?.focus();
    return;
  }
  const others = all.filter((el) => el !== active);
  const next = pickNext(
    active.getBoundingClientRect(),
    others.map((el) => el.getBoundingClientRect()),
    direction,
  );
  const target = next === null ? undefined : others[next];
  if (target) {
    target.focus();
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

/** Apply an abstract Remote input to the page. */
export function handleRemoteInput(input: RemoteInput, repeat = false) {
  if (rideControl && isRideControl(input))
    return rideControl.handle(input, repeat);
  if (input === "start" || input === "next" || input === "previous") return;
  if (input === "left" || input === "right") {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.hasAttribute("data-steps-days")
    ) {
      active.dispatchEvent(
        new CustomEvent(STEP_DAY_EVENT, { detail: input === "left" ? -1 : 1 }),
      );
      return;
    }
  }
  if (rideControl && (input === "left" || input === "right"))
    return step(input === "left" ? -1 : 1);
  if (
    input === "up" ||
    input === "down" ||
    input === "left" ||
    input === "right"
  )
    return move(input);
  if (input === "back") return backHandlers[backHandlers.length - 1]?.();
  if (input === "select") {
    const el = document.activeElement;
    if (el instanceof HTMLElement && el !== document.body) el.click();
    else candidates()[0]?.focus();
    return;
  }
}

const KEYS: Record<string, RemoteInput> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Escape: "back",
};

const typesText = (el: Element | null) =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement &&
    !["button", "checkbox", "radio", "submit", "range"].includes(el.type));

const usesArrowsNatively = (el: Element | null) =>
  typesText(el) ||
  el instanceof HTMLSelectElement ||
  (el instanceof HTMLInputElement &&
    (el.type === "range" || el.type === "radio"));

export type PadStatus = "none" | "connected" | "unsupported";

let padStatus: PadStatus = "none";
let padDetail = "";
const padListeners = new Set<() => void>();

function setPadStatus(next: PadStatus) {
  if (next === padStatus) return;
  padStatus = next;
  padListeners.forEach((l) => l());
}

/**
 * Whether a gamepad is visible to the page. Browsers hide a paired gamepad until
 * a button is pressed on it while the page is focused, so "none" can also mean asleep.
 */
export function usePadStatus(): PadStatus {
  return useSyncExternalStore(
    (listener) => {
      padListeners.add(listener);
      return () => void padListeners.delete(listener);
    },
    () => padStatus,
  );
}

export function GamepadIndicator() {
  const status = usePadStatus();
  const text =
    status === "connected"
      ? "Gamepad connected"
      : status === "unsupported"
        ? `Gamepad found but not supported (needs the standard layout): ${padDetail}`
        : "No gamepad: pair it in Windows, then press a button";
  return (
    <div role="status" className={`gamepad-indicator gamepad-${status}`}>
      <span aria-hidden="true" className="gamepad-dot" />
      {text}
    </div>
  );
}

function snapshot(pad: Gamepad): GamepadSnapshot {
  return { axes: pad.axes, buttons: pad.buttons.map((b) => b.pressed) };
}

/**
 * Starts Remote navigation: Xbox gamepads (found by polling, so plugging in or
 * waking one needs no reload) and the keyboard. Returns a function to stop it.
 */
export function startRemoteNavigation(): () => void {
  const remote = createRemote();
  let frame = 0;
  const tick = (now: number) => {
    const pads =
      typeof navigator.getGamepads === "function"
        ? navigator.getGamepads()
        : [];
    const seen = pads.filter((p): p is Gamepad => p !== null && p.connected);
    const pad = seen.find((p) => p.mapping === "standard") ?? null;
    padDetail =
      pad || !seen[0] ? "" : `${seen[0].id}, mapping "${seen[0].mapping}"`;
    setPadStatus(pad ? "connected" : seen.length > 0 ? "unsupported" : "none");
    for (const press of remote.pollPresses(pad ? snapshot(pad) : null, now))
      handleRemoteInput(press.input, press.repeat);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  const onKey = (e: KeyboardEvent) => {
    const input = KEYS[e.key];
    if (!input || e.altKey || e.ctrlKey || e.metaKey) return;
    // Text fields, range sliders, radio groups and selects use arrows natively.
    if (input !== "back" && usesArrowsNatively(document.activeElement)) return;
    e.preventDefault();
    handleRemoteInput(input, e.repeat);
  };
  window.addEventListener("keydown", onKey);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("keydown", onKey);
  };
}

type Ask = { message: string; resolve: (ok: boolean) => void };
let showAsk: ((ask: Ask | null) => void) | null = null;

/** In-app replacement for window.confirm, so a Remote can answer it. Resolves false if dismissed with Back. */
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
    <div className="dialog-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Confirm"
        className="dialog"
      >
        <p className="dialog__message">{message}</p>
        <div className="dialog__actions">
          <button type="button" ref={cancel} onClick={() => onAnswer(false)}>
            Cancel
          </button>
          <button type="button" onClick={() => onAnswer(true)}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
