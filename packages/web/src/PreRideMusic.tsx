import { GENRE_LABELS, GENRES, type Genre } from "@turbo/core";
import { Button, Card, FilterBar } from "./components.js";

export type PreRideMusicStatus = "not-connected" | "needs-sources" | "ready";

export interface PreRideMusicProps {
  readonly status: PreRideMusicStatus;
  readonly service: string;
  readonly genre: Genre | "off";
  readonly onGenre: (genre: Genre | "off") => void;
  readonly problem: {
    message: string;
    reconnect: boolean;
    missingPlaylists?: boolean;
  } | null;
  readonly addMissingLabel: string | null;
  readonly busy: boolean;
  readonly addError: string | null;
  readonly onOpenSettings: () => void;
  readonly onAddPlaylists: () => void;
  readonly onReconnect: () => void;
  readonly onRideWithoutMusic: () => void;
}

const OPTIONS: readonly { value: Genre | "off"; label: string }[] = [
  ...GENRES.map((g) => ({ value: g, label: GENRE_LABELS[g] })),
  { value: "off", label: "Off" },
];

function sourcesPrompt(p: PreRideMusicProps) {
  return (
    <>
      <p className="preride-hint">
        Add suggested playlists to your Spotify to ride with music.
      </p>
      <div className="preride-actions">
        <Button onClick={p.onAddPlaylists} disabled={p.busy}>
          {p.busy ? "Adding playlists…" : "Add suggested playlists"}
        </Button>
      </div>
      {p.addError ? (
        <p role="alert" className="ride-message-bad">
          {p.addError}
        </p>
      ) : null}
    </>
  );
}

function addMissingButton(p: PreRideMusicProps) {
  return (
    <>
      <div className="preride-actions">
        <Button onClick={p.onAddPlaylists} disabled={p.busy}>
          {p.busy ? "Adding playlists…" : p.addMissingLabel}
        </Button>
      </div>
      {p.addError ? (
        <p role="alert" className="ride-message-bad">
          {p.addError}
        </p>
      ) : null}
    </>
  );
}

function musicBody(p: PreRideMusicProps) {
  if (p.status === "not-connected") {
    return p.problem ? null : (
      <Button onClick={p.onOpenSettings}>Connect a Music Service</Button>
    );
  }
  if (p.status === "needs-sources") return sourcesPrompt(p);
  return (
    <>
      <FilterBar
        label="Genre"
        options={OPTIONS}
        value={p.genre}
        onChange={p.onGenre}
      />
      {p.addMissingLabel && !p.problem?.missingPlaylists
        ? addMissingButton(p)
        : null}
    </>
  );
}

export function PreRideMusic(p: PreRideMusicProps) {
  const body = musicBody(p);
  return (
    <Card className="preride-music">
      <h2>Music</h2>
      {p.problem ? (
        <>
          <p role="alert" className="preride-warning ride-message-bad">
            {p.problem.message}
          </p>
          <div className="preride-actions">
            {p.problem.reconnect ? (
              <Button onClick={p.onReconnect} disabled={p.busy}>
                Reconnect {p.service}
              </Button>
            ) : null}
            {p.problem.missingPlaylists && p.addMissingLabel ? (
              <Button onClick={p.onAddPlaylists} disabled={p.busy}>
                {p.busy ? "Adding playlists…" : p.addMissingLabel}
              </Button>
            ) : null}
            {p.status === "not-connected" ? (
              <Button onClick={p.onOpenSettings}>
                Connect a Music Service
              </Button>
            ) : null}
            <Button onClick={p.onRideWithoutMusic}>Ride without music</Button>
          </div>
        </>
      ) : null}
      {body}
    </Card>
  );
}
