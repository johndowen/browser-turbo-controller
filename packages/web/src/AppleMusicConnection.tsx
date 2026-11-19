import {
  type AppleMusicAccount,
  connectOnly,
  describeAppleMusicSource,
  type MusicSourceStore,
  replaceAppleMusicSource,
  resetAppleMusicSource,
  type SpotifyAccount,
  unreadableAppleMusicSources,
} from "@turbo/core";
import { useMemo, useState } from "react";
import { Button } from "./components.js";
import {
  type MusicSourceActions,
  MusicSourcesSettings,
} from "./MusicSourcesSettings.js";

function appleMusicSourceActions(
  account: AppleMusicAccount,
  sources: MusicSourceStore,
): MusicSourceActions {
  return {
    service: "Apple Music",
    placeholder: "https://music.apple.com/…/playlist/…",
    suggestedLabel: "Suggested tracks",
    describe: (genre, tier) => describeAppleMusicSource(sources, genre, tier),
    replace: (genre, tier, link) =>
      replaceAppleMusicSource(account, sources, genre, tier, link),
    reset: async (genre, tier) => {
      resetAppleMusicSource(sources, genre, tier);
      return { ok: true };
    },
    restore: async (genre, tier) => {
      resetAppleMusicSource(sources, genre, tier);
      return { ok: true };
    },
    unreadable: () => unreadableAppleMusicSources(account, sources),
  };
}

export function AppleMusicConnection({
  account,
  sources,
  spotify,
  onChange,
}: {
  account: AppleMusicAccount;
  sources: MusicSourceStore;
  spotify?: SpotifyAccount;
  onChange?: () => void;
}) {
  const [, redraw] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actions = useMemo(
    () => appleMusicSourceActions(account, sources),
    [account, sources],
  );
  const connected = account.connected;
  const changed = () => {
    redraw((n) => n + 1);
    onChange?.();
  };
  const connect = async () => {
    setBusy(true);
    setError(null);
    const result = await connectOnly(() => account.connect(), [spotify]);
    setBusy(false);
    if (!result.ok) setError(result.message);
    changed();
  };
  return (
    <section className="form-stack" aria-label="Apple Music">
      <p>
        <strong>Apple Music</strong>{" "}
        <span role="status" className={connected ? "msg--ok" : "muted"}>
          {connected ? "Connected" : "Not connected"}
        </span>
      </p>
      <p className="note">
        Plays music while you ride. Needs an Apple Music subscription.
        Connecting it disconnects Spotify. Signed in, it follows you to other
        devices. Never in any backup, Ride File or export.
      </p>
      <div className="form-actions">
        {connected ? (
          <Button
            onClick={() => {
              account.disconnect();
              setError(null);
              changed();
            }}
          >
            Disconnect Apple Music
          </Button>
        ) : (
          <Button onClick={connect} disabled={busy}>
            {busy ? "Connecting…" : "Connect Apple Music"}
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert" className="msg--error">
          {error}
        </p>
      ) : null}
      {connected ? <MusicSourcesSettings actions={actions} /> : null}
    </section>
  );
}
