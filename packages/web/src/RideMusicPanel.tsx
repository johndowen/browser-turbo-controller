import { GENRE_LABELS, GENRES, type Genre } from "@turbo/core";
import { useState } from "react";
import { Button, FilterBar, Notice } from "./components.js";
import { Icon } from "./icons.js";

export type RideMusicMode =
  | { readonly kind: "off" }
  | { readonly kind: "on" }
  | { readonly kind: "stopped"; readonly reason: string };

export interface RideMusicPanelProps {
  readonly mode: RideMusicMode;
  readonly genre: Genre | "off";
  readonly connection: "none" | "not-connected" | "needs-sources" | "ready";
  readonly busy: boolean;
  readonly onChoose: (genre: Genre | "off") => void;
  readonly onRetry: () => void;
  readonly onOpenSettings: () => void;
}

const OPTIONS: readonly { value: Genre | "off"; label: string }[] = [
  ...GENRES.map((g) => ({ value: g, label: GENRE_LABELS[g] })),
  { value: "off", label: "Off" },
];

function offReason(
  connection: RideMusicPanelProps["connection"],
  genre: Genre | "off",
): string {
  if (connection === "none" || connection === "not-connected")
    return "No music service is connected.";
  if (connection === "needs-sources")
    return "Suggested playlists are not set up yet.";
  return genre === "off"
    ? "No genre is chosen."
    : "Choose a genre to start music.";
}

function statusLabel(mode: RideMusicMode, genre: Genre | "off"): string {
  if (mode.kind !== "on") return "Music off";
  return `Music on: ${genre === "off" ? "playing" : GENRE_LABELS[genre]}`;
}

function chooseButtonLabel(p: RideMusicPanelProps): string {
  if (p.busy) return "Starting music…";
  return p.mode.kind === "on" ? "Change genre" : "Start music";
}

export function RideMusicPanel(p: RideMusicPanelProps) {
  const [choosing, setChoosing] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const canChoose = p.connection === "ready";
  const stopped = p.mode.kind === "stopped" && !dismissed;
  const label = statusLabel(p.mode, p.genre);
  return (
    <section className="ride-music-panel" aria-label="Music status">
      <div className="ride-music-status">
        <span
          className={`ride-music-badge ride-music-badge--${p.mode.kind === "on" ? "on" : "off"}`}
        >
          <Icon name={p.mode.kind === "on" ? "check" : "warning"} />
          {label}
        </span>
        {canChoose ? (
          <Button
            aria-expanded={choosing}
            disabled={p.busy}
            onClick={() => setChoosing(!choosing)}
          >
            {chooseButtonLabel(p)}
          </Button>
        ) : (
          <Button onClick={p.onOpenSettings}>
            {p.connection === "needs-sources"
              ? "Set up playlists"
              : "Connect a Music Service"}
          </Button>
        )}
      </div>
      {p.mode.kind === "off" ? (
        <p className="ride-music-why">{offReason(p.connection, p.genre)}</p>
      ) : null}
      {stopped && p.mode.kind === "stopped" ? (
        <Notice
          tone="problem"
          className="ride-music-stopped"
          action={
            <span className="ride-music-stopped__actions">
              <Button disabled={p.busy} onClick={p.onRetry}>
                Try again
              </Button>
              <Button onClick={() => setDismissed(true)}>Dismiss</Button>
            </span>
          }
        >
          Music stopped. {p.mode.reason} The Ride carries on.
        </Notice>
      ) : null}
      {choosing && canChoose ? (
        <FilterBar
          label="Genre"
          options={OPTIONS}
          value={p.mode.kind === "on" ? p.genre : "off"}
          onChange={(g) => {
            setChoosing(false);
            p.onChoose(g);
          }}
        />
      ) : null}
    </section>
  );
}
