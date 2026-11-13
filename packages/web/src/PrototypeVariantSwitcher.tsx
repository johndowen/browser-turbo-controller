// PROTOTYPE, throwaway: question = "what should the app look and feel like?"
// Five variants: a different structure on the Workouts list, plus a matching look app-wide.
// Switch via ?variant=<key>, Alt+Left/Right or the pink bar. Dev builds only.
import { useEffect, useState } from "react";

const VARIANTS = [
  { key: "current", name: "Current", hint: "today: filter chips + card grid" },
  {
    key: "night",
    name: "Cockpit",
    hint: "next-up hero + zone shelves; black/lime",
  },
  {
    key: "paper",
    name: "Training log",
    hint: "grouped table, sentence filters; paper/serif",
  },
  {
    key: "velodrome",
    name: "Zone board",
    hint: "one column per zone; navy/orange",
  },
  {
    key: "studio",
    name: "Split view",
    hint: "list beside live preview; white/violet",
  },
] as const;

export type Key = (typeof VARIANTS)[number]["key"];

function fromUrl(): Key {
  const raw = new URLSearchParams(window.location.search).get("variant");
  return VARIANTS.find((t) => t.key === raw)?.key ?? "current";
}

function apply(key: Key) {
  active = key;
  const root = document.documentElement;
  if (key === "current") delete root.dataset.protoVariant;
  else root.dataset.protoVariant = key;
  const url = new URL(window.location.href);
  url.searchParams.set("variant", key);
  window.history.replaceState(window.history.state, "", url);
  console.info("[prototype] variant =", key);
  window.dispatchEvent(new Event("proto-variant"));
}

let active: Key = fromUrl();

export function useProtoVariant(): Key {
  const [key, setKey] = useState<Key>(() => active);
  useEffect(() => {
    const on = () => setKey(active);
    window.addEventListener("proto-variant", on);
    return () => window.removeEventListener("proto-variant", on);
  }, []);
  return key;
}

export function PrototypeVariantSwitcher() {
  const [key, setKey] = useState<Key>(fromUrl);
  const index = VARIANTS.findIndex((t) => t.key === key);
  const variant = VARIANTS[index] ?? VARIANTS[0];
  const step = (by: number) =>
    setKey((k) => {
      const i = VARIANTS.findIndex((t) => t.key === k);
      return (
        VARIANTS[(i + by + VARIANTS.length) % VARIANTS.length]?.key ?? "current"
      );
    });

  useEffect(() => apply(key), [key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.isContentEditable || t.closest("input, textarea, select"))
      )
        return;
      e.preventDefault();
      step(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      className="proto-variant-bar"
      role="toolbar"
      aria-label="Prototype variant switcher"
    >
      <button
        type="button"
        aria-label="Previous variant"
        onClick={() => step(-1)}
      >
        ←
      </button>
      <span className="proto-variant-bar__label">
        {index + 1}/{VARIANTS.length} · {variant.name}
        <span className="proto-variant-bar__hint">{variant.hint}</span>
      </span>
      <button type="button" aria-label="Next variant" onClick={() => step(1)}>
        →
      </button>
    </div>
  );
}
