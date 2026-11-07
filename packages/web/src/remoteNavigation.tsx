import { useEffect, useRef, useState } from "react";
import { createRemote, type GamepadSnapshot, type RemoteInput } from "@turbo/core";
import { pickNext, type Direction } from "./spatialFocus.js";

const FOCUSABLE =
  'button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';

// Back handlers, innermost (most recently mounted) last.
const backHandlers: Array<() => void> = [];

/** Register what Back does while this component is mounted: close a dialog or return to the previous screen. */
export function useBack(handler: () => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const entry = () => latest.current();
    backHandlers.push(entry);
    return () => {
      const at = backHandlers.lastIndexOf(entry);
      if (at >= 0) backHandlers.splice(at, 1);
    };
  }, []);
}

function candidates(): HTMLElement[] {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  const root = dialog ?? document;
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => {
    if (el.matches(":disabled") || (el instanceof HTMLInputElement && el.type === "hidden")) return false;
    if (el.closest("[inert]")) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

function move(direction: Direction) {
  const all = candidates();
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (!active || !all.includes(active)) {
    all[0]?.focus();
    return;
  }
  const others = all.filter((el) => el !== active);
  const next = pickNext(active.getBoundingClientRect(), others.map((el) => el.getBoundingClientRect()), direction);
  const target = next === null ? undefined : others[next];
  if (target) {
    target.focus();
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

/** Apply an abstract Remote input to the page. */
export function handleRemoteInput(input: RemoteInput) {
  if (input === "back") return backHandlers[backHandlers.length - 1]?.();
  if (input === "select") {
    const el = document.activeElement;
    if (el instanceof HTMLElement && el !== document.body) el.click();
    else candidates()[0]?.focus();
    return;
  }
  move(input);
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
  (el instanceof HTMLInputElement && !["button", "checkbox", "radio", "submit", "range"].includes(el.type));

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
    const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
    const pad = pads.find((p): p is Gamepad => p !== null && p.connected && p.mapping === "standard") ?? null;
    for (const input of remote.poll(pad ? snapshot(pad) : null, now)) handleRemoteInput(input);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  const onKey = (e: KeyboardEvent) => {
    const input = KEYS[e.key];
    if (!input || e.altKey || e.ctrlKey || e.metaKey) return;
    // Arrows belong to text editing and range sliders when those have focus.
    if (input !== "back" && (typesText(document.activeElement) || (document.activeElement instanceof HTMLInputElement && document.activeElement.type === "range"))) return;
    // Radio groups and selects use arrows natively.
    if (input !== "back" && (document.activeElement instanceof HTMLSelectElement || (document.activeElement instanceof HTMLInputElement && document.activeElement.type === "radio"))) return;
    e.preventDefault();
    handleRemoteInput(input);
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

function ConfirmDialog({ message, onAnswer }: { message: string; onAnswer: (ok: boolean) => void }) {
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
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "center", zIndex: 10 }}>
      <div role="dialog" aria-modal="true" aria-label="Confirm" style={{ background: "#fff", borderRadius: 6, padding: 20, maxWidth: 480 }}>
        <p style={{ marginTop: 0 }}>{message}</p>
        <button type="button" ref={cancel} onClick={() => onAnswer(false)}>
          Cancel
        </button>{" "}
        <button type="button" onClick={() => onAnswer(true)}>
          OK
        </button>
      </div>
    </div>
  );
}
