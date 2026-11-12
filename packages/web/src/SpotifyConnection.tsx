import {
  addSuggestedPlaylists,
  type MusicSourceStore,
  type SpotifyAccount,
  SUGGESTED_PLAYLIST_COUNT,
  shouldOfferSuggestedPlaylists,
} from "@turbo/core";
import { useState } from "react";
import { Button } from "./components.js";
import { MusicSourcesSettings } from "./MusicSourcesSettings.js";

/** Settings entry for Spotify: status, Connect and Disconnect. */
export function SpotifyConnection({
  account,
  sources,
}: {
  account: SpotifyAccount;
  sources: MusicSourceStore;
}) {
  const [, redraw] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [added, setAdded] = useState(false);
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
  const offer = shouldOfferSuggestedPlaylists(account, sources);
  const connect = async () => {
    setBusy(true);
    setError(null);
    const result = await account.connect();
    setBusy(false);
    if (!result.ok) setError(result.message);
    redraw((n) => n + 1);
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
        Plays music while you ride. Needs Spotify Premium. The sign-in stays in
        this browser and is never included in any backup, Ride File or export.
      </p>
      <div className="form-actions">
        {connected ? (
          <Button
            onClick={() => {
              account.disconnect();
              setError(null);
              redraw((n) => n + 1);
            }}
          >
            Disconnect Spotify
          </Button>
        ) : (
          <Button onClick={connect} disabled={busy}>
            {busy ? "Connecting…" : "Connect Spotify"}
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
      {connected && !offer ? (
        <MusicSourcesSettings account={account} sources={sources} />
      ) : null}
    </section>
  );
}
