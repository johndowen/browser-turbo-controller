import type { RideSummary } from "@turbo/core";
import { type ReactNode, useEffect, useRef } from "react";
import { Icon } from "./icons.js";
import type { RideAction, RideActionMessage } from "./rideActions.js";
import "./rideMenu.css";

export function RideMenuMessage({ message }: { message: RideActionMessage }) {
  return (
    <div
      role={message.failed ? "alert" : "status"}
      className={message.failed ? "danger" : "success"}
    >
      {message.text}
    </div>
  );
}

export function RideMenu({
  ride,
  card,
  open,
  onOpenChange,
  actions,
  message,
}: {
  ride: RideSummary;
  card: (openMenu: () => void) => ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: readonly RideAction[];
  message: RideActionMessage | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  const close = useRef(onOpenChange);
  close.current = onOpenChange;

  const items = () =>
    Array.from(
      menu.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([disabled])',
      ) ?? [],
    );

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      menu.current
        ?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')
        ?.focus();
    } else if (wasOpen.current) {
      wasOpen.current = false;
      trigger.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target))
        close.current(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const openFrom = (el: HTMLElement | null) => {
    trigger.current = el;
    onOpenChange(true);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onOpenChange(false);
      return;
    }
    const list = items();
    const at = list.findIndex((el) => el.matches(":focus"));
    const move = (to: number) => {
      e.preventDefault();
      list[(to + list.length) % list.length]?.focus();
    };
    if (e.key === "ArrowDown") move(at + 1);
    else if (e.key === "ArrowUp") move(at - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(list.length - 1);
    else if (e.key === "Tab") onOpenChange(false);
  };

  return (
    <div className="ride-menu-host" ref={root}>
      {card(() => openFrom(root.current?.querySelector("button") ?? null))}
      <button
        type="button"
        className="ride-menu-button"
        aria-label={`Actions for ${ride.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) =>
          open ? onOpenChange(false) : openFrom(e.currentTarget)
        }
      >
        <Icon name="menu" />
      </button>
      {open ? (
        <div
          ref={menu}
          className="ride-menu"
          role="menu"
          aria-label={`Actions for ${ride.name}`}
          onKeyDown={onKeyDown}
        >
          {actions.map((a) =>
            a.kind === "button" ? (
              <button
                key={a.key}
                type="button"
                role="menuitem"
                disabled={a.disabled}
                className={a.apart ? "ride-menu__apart" : undefined}
                onClick={() => {
                  if (a.key === "open" || a.key === "delete")
                    onOpenChange(false);
                  a.run();
                }}
              >
                {a.label}
              </button>
            ) : a.kind === "link" ? (
              <a
                key={a.key}
                role="menuitem"
                href={a.href}
                target="_blank"
                rel="noreferrer"
                onClick={() => onOpenChange(false)}
              >
                {a.label}
              </a>
            ) : (
              <span
                key={a.key}
                role="menuitem"
                aria-disabled="true"
                tabIndex={-1}
              >
                <Icon name="check" /> {a.label}
              </span>
            ),
          )}
          {message ? <RideMenuMessage message={message} /> : null}
        </div>
      ) : null}
    </div>
  );
}
