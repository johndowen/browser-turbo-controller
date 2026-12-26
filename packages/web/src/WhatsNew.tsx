import type { FitnessDay, SettingValues } from "@turbo/core";
import { useEffect, useRef } from "react";
import { useAccountFitness } from "./accountFitness.js";
import { Button, Dialog } from "./components.js";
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
  if (s.seen !== undefined) {
    const at = oldestFirst.findIndex((i) => i.id === s.seen);
    return at < 0 ? [] : oldestFirst.slice(at + 1);
  }
  const since = s.lastRideDay;
  if (since === null) return [];
  return oldestFirst.filter((i) => i.date >= since);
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
}: {
  items: readonly WhatsNewItem[];
  onGotIt: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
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
    <Dialog label="What's new" boxRef={box} onKeyDown={onKeyDown}>
      <h2>What's new</h2>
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
      <Button variant="primary" onClick={onGotIt}>
        {ACKNOWLEDGE}
      </Button>
    </Dialog>
  );
}
