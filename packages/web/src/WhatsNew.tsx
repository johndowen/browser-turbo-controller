import { type FitnessDay, localDay, type SettingValues } from "@turbo/core";
import { useLayoutEffect, useRef, useState } from "react";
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

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function dayLabel(date: string, today: string): string {
  const prev = new Date(`${today}T12:00:00Z`);
  prev.setUTCDate(prev.getUTCDate() - 1);
  if (date === today) return "Today";
  if (date === prev.toISOString().slice(0, 10)) return "Yesterday";
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

function dayGroups(items: readonly WhatsNewItem[], today: string) {
  const sorted = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      if (a.item.date !== b.item.date)
        return a.item.date < b.item.date ? 1 : -1;
      return a.index - b.index;
    })
    .map((e) => e.item);
  const out: { date: string; label: string; items: WhatsNewItem[] }[] = [];
  for (const item of sorted) {
    const last = out[out.length - 1];
    if (last && last.date === item.date) last.items.push(item);
    else
      out.push({
        date: item.date,
        label: dayLabel(item.date, today),
        items: [item],
      });
  }
  return out;
}

export function WhatsNewDialog({
  items,
  today,
  onGotIt,
  onClose,
}: {
  items: readonly WhatsNewItem[];
  today: string;
  onGotIt: () => void;
  onClose?: () => void;
}) {
  useBack(() => onClose?.(), onClose !== undefined);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    list.current?.focus();
  }, []);
  const [quiet, setQuiet] = useState(true);
  const onKeyDown = (e: React.KeyboardEvent) => {
    setQuiet(false);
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
  const days = dayGroups(items, today);
  return (
    <Dialog
      label="What's new"
      className="whats-new"
      backdropClassName="whats-new-backdrop"
      boxRef={box}
      onKeyDown={onKeyDown}
    >
      <h2>What's new</h2>
      {/* biome-ignore lint/a11y/useSemanticElements: the markup is fixed to a div region */}
      <div
        ref={list}
        className={
          quiet ? "whats-new__list whats-new__list--quiet" : "whats-new__list"
        }
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a focusable list lets the keyboard scroll it
        tabIndex={0}
        role="region"
        aria-label="Changes"
      >
        {days.map((d) => (
          <section className="whats-new__day" key={d.date}>
            {days.length > 1 || items.length > 1 || onClose !== undefined ? (
              <h3 className="whats-new__date">{d.label}</h3>
            ) : null}
            <ul className="whats-new__items">
              {d.items.map((i) => (
                <li className="whats-new__item" key={i.id}>
                  {i.title !== undefined ? (
                    <span className="whats-new__title">
                      {i.kind === "fix" ? (
                        <>
                          {i.title}{" "}
                          <span className="whats-new__fixed">Fixed</span>
                        </>
                      ) : (
                        i.title
                      )}
                    </span>
                  ) : null}
                  <span className="whats-new__text">{i.text}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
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
        <WhatsNewDialog
          items={items}
          today={localDay(Date.now())}
          onGotIt={close}
          onClose={close}
        />
      ) : null}
    </Section>
  );
}
