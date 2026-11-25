import {
  type AppleMusicAccount,
  addMissingPlaylistsLabel,
  addSuggestedPlaylists,
  appCreatedPlaylists,
  connectOnly,
  describeMusicSource,
  type MusicSourceStore,
  removeSuggestedPlaylists,
  replaceMusicSource,
  resetMusicSource,
  restoreMusicSource,
  type SpotifyAccount,
  SUGGESTED_PLAYLIST_COUNT,
  shouldOfferMissingPlaylists,
  shouldOfferSuggestedPlaylists,
  unreadableMusicSources,
} from "@turbo/core";
import { useMemo, useState } from "react";
import { Button } from "./components.js";
import { askConfirm } from "./confirm.js";
import {
  type MusicSourceActions,
  MusicSourcesSettings,
} from "./MusicSourcesSettings.js";

export function spotifySourceActions(
  account: SpotifyAccount,
  sources: MusicSourceStore,
): MusicSourceActions {
  return {
    service: "Spotify",
    placeholder: "https://open.spotify.com/playlist/…",
    suggestedLabel: "Suggested playlist",
    describe: (genre, tier) => describeMusicSource(sources, genre, tier),
    replace: (genre, tier, link) =>
      replaceMusicSource(account, sources, genre, tier, link),
    reset: (genre, tier) => resetMusicSource(account, sources, genre, tier),
    restore: (genre, tier) => restoreMusicSource(account, sources, genre, tier),
    unreadable: () => unreadableMusicSources(account, sources),
  };
}

export function SpotifyConnection({
  account,
  sources,
  appleMusic,
  onChange,
}: {
  account: SpotifyAccount;
  sources: MusicSourceStore;
  appleMusic?: AppleMusicAccount;
  onChange?: () => void;
}) {
  const [, redraw] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [added, setAdded] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removedNote, setRemovedNote] = useState<string | null>(null);
  const connected = account.status === "connected";
  const addPlaylists = async () => {
    setAdding(true);
    setError(null);
    if (needsReconnect) {
      const signedIn = await account.connect();
      if (!signedIn.ok) {
        setAdding(false);
        setError(signedIn.message);
        redraw((n) => n + 1);
        return;
      }
      setNeedsReconnect(false);
    }
    const result = await addSuggestedPlaylists(account, sources);
    setAdding(false);
    if (result.ok) setAdded(true);
    else {
      setError(result.message);
      setNeedsReconnect(result.reconnect);
    }
    redraw((n) => n + 1);
  };
  const removable = appCreatedPlaylists(sources).length;
  const removePlaylists = async () => {
    const n = removable;
    const plural = n === 1 ? "playlist" : "playlists";
    if (
      !(await askConfirm(
        `Remove ${n} suggested ${plural} from your Spotify? They leave your library, and Spotify keeps them for a while on its "Recover playlists" page. Any playlist you chose yourself stays.`,
      ))
    )
      return;
    setRemoving(true);
    setError(null);
    setAdded(false);
    setRemovedNote(null);
    const result = await removeSuggestedPlaylists(account, sources);
    setRemoving(false);
    if (result.ok) setRemovedNote(`Removed ${result.removed} ${plural}.`);
    else {
      setError(
        result.reconnect
          ? result.message
          : `Removed ${result.removed} of ${n} ${plural}. ${result.message} Try again to remove the rest.`,
      );
    }
    redraw((c) => c + 1);
  };
  const actions = useMemo(
    () => spotifySourceActions(account, sources),
    [account, sources],
  );
  const offer = shouldOfferSuggestedPlaylists(account, sources);
  const offerMissing = shouldOfferMissingPlaylists(account, sources);
  const connect = async () => {
    setBusy(true);
    setError(null);
    const result = await connectOnly(() => account.connect(), [appleMusic]);
    setBusy(false);
    if (!result.ok) setError(result.message);
    redraw((n) => n + 1);
    onChange?.();
  };
  return (
    <section className="form-stack" aria-label="Spotify">
      <p>
        <strong>Spotify</strong>{" "}
        <span role="status" className={connected ? "msg--ok" : "muted"}>
          {connected ? "Connected" : "Not connected"}
        </span>
      </p>
      <p className="note">
        Plays music while you ride. Needs Spotify Premium. Signed in, it follows
        you to your other devices. It is never included in any backup, Ride File
        or export.
      </p>
      <div className="form-actions">
        {connected ? (
          <Button
            onClick={() => {
              account.disconnect();
              setError(null);
              redraw((n) => n + 1);
              onChange?.();
            }}
          >
            Disconnect Spotify
          </Button>
        ) : (
          <Button onClick={connect} disabled={busy}>
            {connectLabel(busy, account.needsConsent)}
          </Button>
        )}
      </div>
      {connected && (offer || needsReconnect) ? (
        <div className="form-stack">
          <p>
            Add suggested music to your Spotify? This creates{" "}
            {SUGGESTED_PLAYLIST_COUNT} private playlists in your account, one
            for each Genre and Energy Tier.
          </p>
          <div className="form-actions">
            <Button onClick={addPlaylists} disabled={adding}>
              {adding
                ? "Adding playlists…"
                : needsReconnect
                  ? "Reconnect Spotify and add playlists"
                  : "Add suggested playlists"}
            </Button>
          </div>
        </div>
      ) : null}
      {offerMissing && !needsReconnect ? (
        <div className="form-actions">
          <Button onClick={addPlaylists} disabled={adding}>
            {adding ? "Adding playlists…" : addMissingPlaylistsLabel(sources)}
          </Button>
        </div>
      ) : null}
      {connected && removable > 0 ? (
        <div className="form-actions">
          <Button onClick={removePlaylists} disabled={removing}>
            {removing ? "Removing playlists…" : "Remove suggested playlists"}
          </Button>
        </div>
      ) : null}
      {removedNote ? (
        <p role="status" className="msg--ok">
          {removedNote}
        </p>
      ) : null}
      {added ? (
        <p role="status" className="msg--ok">
          Suggested playlists added to your Spotify.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="msg--error">
          {error}
        </p>
      ) : null}
      {connected && !offer ? <MusicSourcesSettings actions={actions} /> : null}
    </section>
  );
}

function connectLabel(busy: boolean, needsConsent: boolean): string {
  if (busy) return "Connecting…";
  if (needsConsent) return "Connect again";
  return "Connect Spotify";
}
