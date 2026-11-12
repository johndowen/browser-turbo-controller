import { PREMIUM_MESSAGE, type SpotifyAccount } from "@turbo/core";
import { useState } from "react";
import { Button } from "./components.js";

/** Settings entry for Spotify: status, Connect and Disconnect. */
export function SpotifyConnection({ account }: { account: SpotifyAccount }) {
  const [, redraw] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connected = account.status === "connected";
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
      {error ? (
        <p role="alert" className="msg--error">
          {error === PREMIUM_MESSAGE ? PREMIUM_MESSAGE : error}
        </p>
      ) : null}
    </section>
  );
}
