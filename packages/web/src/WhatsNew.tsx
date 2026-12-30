import type { FitnessDay, SettingValues } from "@turbo/core";
import { useEffect, useRef, useState } from "react";
import { useAccountFitness } from "./accountFitness.js";
import { Button, Dialog, Section } from "./components.js";
import { useBack } from "./confirm.js";
import { FOCUSABLE, trapTab } from "./welcomeFlow.js";
import { ACKNOWLEDGE, type WhatsNewItem } from "./whatsNew.js";

export const useRideDays = useAccountFitness;

export function lastRideDay(
  days: readonly FitnessDay[] | undefined,
): string | null {
  let last: string | null = null;
  for (const d of days ?? []) {
    if (d.load > 0 && (last === null || d.date > last)) last = d.date;
  }
  return last;
}

export function whatsNewItems(s: {
  items: readonly WhatsNewItem[];
  seen: string | undefined;
  lastRideDay: string | null;
}): WhatsNewItem[] {
  const oldestFirst = s.items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      if (a.item.date !== b.item.date)
        return a.item.date < b.item.date ? -1 : 1;
      return b.index - a.index;
    })
    .map((e) => e.item);
  let shown: WhatsNewItem[];
  if (s.seen !== undefined) {
    const at = oldestFirst.findIndex((i) => i.id === s.seen);
    shown = at < 0 ? [] : oldestFirst.slice(at + 1);
  } else {
    const since = s.lastRideDay;
    shown = since === null ? [] : oldestFirst.filter((i) => i.date >= since);
  }
  const newest = shown.reverse();
  return [
    ...newest.filter((i) => i.kind === "feature"),
    ...newest.filter((i) => i.kind === "fix"),
  ];
}

export function whatsNewOpen(s: {
  account: SettingValues | undefined;
  signedIn: boolean;
  busy: boolean;
  answered: boolean;
  items: readonly WhatsNewItem[];
}): boolean {
  return (
    s.signedIn &&
    !s.busy &&
    !s.answered &&
    s.account !== undefined &&
    s.items.length > 0
  );
}

export function WhatsNewDialog({
  items,
  onGotIt,
  onClose,
}: {
  items: readonly WhatsNewItem[];
  onGotIt: () => void;
  onClose?: () => void;
}) {
  useBack(() => onClose?.(), onClose !== undefined);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.focus();
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !box.current) return;
    const nodes = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const active = document.activeElement;
    const target = trapTab(
      nodes,
      active instanceof HTMLElement ? active : null,
      e.shiftKey,
    );
    if (target) {
      e.preventDefault();
      target.focus();
    }
  };
  const features = items.filter((i) => i.kind === "feature");
  const fixes = items.filter((i) => i.kind === "fix");
  return (
    <Dialog
      label="What's new"
      className="whats-new"
      boxRef={box}
      onKeyDown={onKeyDown}
    >
      <h2>What's new</h2>
      {/* biome-ignore lint/a11y/useSemanticElements: the markup is fixed to a div region */}
      <div
        ref={list}
        className="whats-new__list"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a focusable list lets the keyboard scroll it
        tabIndex={0}
        role="region"
        aria-label="Changes"
      >
        {features.length > 0 ? (
          <>
            <h3>New</h3>
            <ul>
              {features.map((i) => (
                <li key={i.id}>{i.text}</li>
              ))}
            </ul>
          </>
        ) : null}
        {fixes.length > 0 ? (
          <>
            <h3>Fixed</h3>
            <ul>
              {fixes.map((i) => (
                <li key={i.id}>{i.text}</li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
      <div className="whats-new__actions">
        <Button variant="primary" onClick={onGotIt}>
          {ACKNOWLEDGE}
        </Button>
      </div>
    </Dialog>
  );
}

export function WhatsNewSection({ items }: { items: readonly WhatsNewItem[] }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    queueMicrotask(() => opener.current?.focus());
  };
  return (
    <Section title="What's new">
      <p className="muted">
        Every change to the app, including ones you have already seen.
      </p>
      <Button ref={opener} onClick={() => setOpen(true)}>
        Show what's new
      </Button>
      {open ? (
        <WhatsNewDialog items={items} onGotIt={close} onClose={close} />
      ) : null}
    </Section>
  );
}
