import {
  ENERGY_TIERS,
  type EnergyTier,
  GENRE_LABELS,
  GENRES,
  type Genre,
  type MusicSourceChange,
  type MusicSourceView,
  musicSourceKey,
  TIER_LABELS,
} from "@turbo/core";
import { useEffect, useState } from "react";
import { Button } from "./components.js";

export interface MusicSourceActions {
  readonly service: string;
  readonly placeholder: string;
  readonly suggestedLabel: string;
  describe(genre: Genre, tier: EnergyTier): MusicSourceView;
  replace(
    genre: Genre,
    tier: EnergyTier,
    link: string,
  ): Promise<MusicSourceChange>;
  reset(genre: Genre, tier: EnergyTier): Promise<MusicSourceChange>;
  restore(genre: Genre, tier: EnergyTier): Promise<MusicSourceChange>;
  unreadable(): Promise<ReadonlySet<string>>;
}

function TierRow({
  actions,
  genre,
  tier,
  needsRepair,
  onChange,
}: {
  actions: MusicSourceActions;
  genre: Genre;
  tier: EnergyTier;
  needsRepair: boolean;
  onChange: () => void;
}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const view = actions.describe(genre, tier);
  const id = `music-${genre}-${tier}`;
  const run = async (action: () => Promise<MusicSourceChange>) => {
    setBusy(true);
    setError(null);
    const result = await action();
    setBusy(false);
    if (result.ok) {
      setLink("");
      onChange();
    } else setError(result.message);
  };
  return (
    <div className="form-stack">
      <p>
        <strong>{TIER_LABELS[tier]}</strong>{" "}
        <span className="muted">
          {view.replaced
            ? `Your playlist: ${view.name ?? "replaced"}`
            : actions.suggestedLabel}
        </span>
      </p>
      {needsRepair ? (
        <p className="msg--error">
          This playlist was deleted, is empty or cannot be read. Restore it to
          ride with this Genre and Energy Tier.
        </p>
      ) : null}
      <label htmlFor={id}>{actions.service} playlist link</label>
      <input
        id={id}
        type="text"
        value={link}
        placeholder={actions.placeholder}
        onChange={(e) => setLink(e.target.value)}
      />
      <div className="form-actions">
        <Button
          disabled={busy || link.trim() === ""}
          onClick={() => run(() => actions.replace(genre, tier, link))}
        >
          Replace
        </Button>
        {needsRepair ? (
          <Button
            disabled={busy}
            onClick={() => run(() => actions.restore(genre, tier))}
          >
            Restore
          </Button>
        ) : null}
        {view.replaced ? (
          <Button
            disabled={busy}
            onClick={() => run(() => actions.reset(genre, tier))}
          >
            Reset to suggested
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="msg--error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function MusicSourcesSettings({
  actions,
}: {
  actions: MusicSourceActions;
}) {
  const [version, setVersion] = useState(0);
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    let live = true;
    void version;
    actions.unreadable().then((keys) => {
      if (live) setBroken(keys);
    });
    return () => {
      live = false;
    };
  }, [actions, version]);
  return (
    <section className="form-stack" aria-label="Music">
      <p>
        <strong>Music</strong>
      </p>
      <p className="note">
        Each Genre plays music for each Energy Tier. Paste a link to one of your
        own {actions.service} playlists to replace it.
      </p>
      {GENRES.map((genre) => (
        <details key={genre} className="settings__disclosure">
          <summary>
            {GENRE_LABELS[genre]}
            {ENERGY_TIERS.some((t) => broken.has(musicSourceKey(genre, t)))
              ? " · needs repair"
              : ""}
          </summary>
          {ENERGY_TIERS.map((tier) => (
            <TierRow
              key={tier}
              actions={actions}
              genre={genre}
              tier={tier}
              needsRepair={broken.has(musicSourceKey(genre, tier))}
              onChange={() => setVersion((n) => n + 1)}
            />
          ))}
        </details>
      ))}
    </section>
  );
}
