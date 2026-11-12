import { GENRE_LABELS, GENRES, type Genre } from "@turbo/core";
import { Button, Card, FilterBar } from "./components.js";

export type PreRideMusicStatus =
  /** Spotify is not connected: link to Settings. */
  | "not-connected"
  /** Connected with no Music Sources yet: offer the suggested playlists. */
  | "needs-sources"
  /** Connected with Music Sources: the Genre picker. */
  | "ready";

export interface PreRideMusicProps {
  readonly status: PreRideMusicStatus;
  readonly genre: Genre | "off";
  readonly onGenre: (genre: Genre | "off") => void;
  /** Why music could not be set up when the Rider tried to start. */
  readonly problem: { message: string; reconnect: boolean } | null;
  /** True while the Soundtrack is being built or the playlists are being added. */
  readonly busy: boolean;
  readonly addError: string | null;
  readonly onOpenSettings: () => void;
  readonly onAddPlaylists: () => void;
  readonly onReconnect: () => void;
  readonly onRideWithoutMusic: () => void;
}

const OPTIONS = [
  ...GENRES.map((g) => ({ value: g as Genre | "off", label: GENRE_LABELS[g] })),
  { value: "off" as Genre | "off", label: "Off" },
];

/** PreRide's music section: pick a Genre, add music, or say why there is none. */
export function PreRideMusic(p: PreRideMusicProps) {
  return (
    <Card className="preride-music">
      <h2>Music</h2>
      {p.problem ? (
        <>
          <p role="alert" className="ride-message-bad">
            {p.problem.message}
          </p>
          <div className="preride-actions">
            {p.problem.reconnect ? (
              <Button onClick={p.onReconnect} disabled={p.busy}>
                Reconnect Spotify
              </Button>
            ) : null}
            <Button onClick={p.onRideWithoutMusic}>Ride without music</Button>
          </div>
        </>
      ) : p.status === "not-connected" ? (
        <Button onClick={p.onOpenSettings}>Connect Spotify to add music</Button>
      ) : p.status === "needs-sources" ? (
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
      ) : (
        <FilterBar
          label="Genre"
          options={OPTIONS}
          value={p.genre}
          onChange={p.onGenre}
        />
      )}
    </Card>
  );
}
