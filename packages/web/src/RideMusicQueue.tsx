import { type SoundtrackQueue, TIER_LABELS } from "@turbo/core";
import { formatClock } from "./format.js";

export interface RideMusicQueueProps {
  readonly queue: SoundtrackQueue;
  readonly audioBlocked?: boolean;
  readonly onStartSound?: () => void;
}

const UPCOMING_SHOWN = 5;

const songName = (s: { title: string | null; artist: string | null }) => ({
  title: s.title ?? "Song",
  artist: s.artist ?? "Unknown artist",
});

export function RideMusicQueue({
  queue,
  audioBlocked = false,
  onStartSound,
}: RideMusicQueueProps) {
  const { now, upcoming } = queue;
  const nowName = now ? songName(now) : null;
  return (
    <section className="ride-queue" aria-label="Soundtrack">
      {audioBlocked ? (
        <div className="ride-queue__blocked" role="alert">
          <p>Your browser is blocking the music. Tap to start the sound.</p>
          <button type="button" onClick={onStartSound}>
            Start the sound
          </button>
        </div>
      ) : now && nowName ? (
        <p className="ride-queue__now">
          <span className="ride-queue__label">Now playing</span>
          <strong>{nowName.title}</strong>
          <span className="ride-queue__artist">{nowName.artist}</span>
          <span className="ride-queue__time">
            {formatClock(now.secondsLeft)} left
          </span>
        </p>
      ) : (
        <p className="ride-queue__none">No song is playing right now.</p>
      )}
      {upcoming.length > 0 ? (
        <ol className="ride-queue__list" aria-label="Coming up">
          {upcoming.slice(0, UPCOMING_SHOWN).map((s) => {
            const name = songName(s);
            return (
              <li key={`${s.trackId}@${s.startsInSeconds}`}>
                <span className="ride-queue__song">
                  <strong>{name.title}</strong>
                  <span className="ride-queue__artist">{name.artist}</span>
                </span>
                <span className="ride-queue__meta">
                  {TIER_LABELS[s.tier]} · in {formatClock(s.startsInSeconds)}
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
