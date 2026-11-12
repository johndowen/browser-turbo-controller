import type { EnergyTier } from "@turbo/core";
import {
  describeMusicSource,
  ENERGY_TIERS,
  GENRE_LABELS,
  GENRES,
  type Genre,
  type MusicSourceStore,
  replaceMusicSource,
  resetMusicSource,
  type SpotifyAccount,
  TIER_LABELS,
} from "@turbo/core";
import { useState } from "react";
import { Button } from "./components.js";

function TierRow({
  account,
  sources,
  genre,
  tier,
  onChange,
}: {
  account: SpotifyAccount;
  sources: MusicSourceStore;
  genre: Genre;
  tier: EnergyTier;
  onChange: () => void;
}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const view = describeMusicSource(sources, genre, tier);
  const id = `music-${genre}-${tier}`;
  const run = async (action: () => ReturnType<typeof resetMusicSource>) => {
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
            : "Suggested playlist"}
        </span>
      </p>
      <label htmlFor={id}>Spotify playlist link</label>
      <input
        id={id}
        type="text"
        value={link}
        placeholder="https://open.spotify.com/playlist/…"
        onChange={(e) => setLink(e.target.value)}
      />
      <div className="form-actions">
        <Button
          disabled={busy || link.trim() === ""}
          onClick={() =>
            run(() => replaceMusicSource(account, sources, genre, tier, link))
          }
        >
          Replace
        </Button>
        {view.replaced ? (
          <Button
            disabled={busy}
            onClick={() =>
              run(() => resetMusicSource(account, sources, genre, tier))
            }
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

/** Settings Music section: each Genre's four Music Sources, replaceable by a pasted playlist link. */
export function MusicSourcesSettings({
  account,
  sources,
}: {
  account: SpotifyAccount;
  sources: MusicSourceStore;
}) {
  const [, redraw] = useState(0);
  return (
    <section className="form-stack" aria-label="Music">
      <p>
        <strong>Music</strong>
      </p>
      <p className="note">
        Each Genre plays a playlist for each Energy Tier. Paste a link to one of
        your own Spotify playlists to replace it.
      </p>
      {GENRES.map((genre) => (
        <details key={genre} className="settings__disclosure">
          <summary>{GENRE_LABELS[genre]}</summary>
          {ENERGY_TIERS.map((tier) => (
            <TierRow
              key={tier}
              account={account}
              sources={sources}
              genre={genre}
              tier={tier}
              onChange={() => redraw((n) => n + 1)}
            />
          ))}
        </details>
      ))}
    </section>
  );
}
