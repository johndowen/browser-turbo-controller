import { type SoundtrackQueue, TIER_LABELS } from "@turbo/core";
import { formatClock } from "./format.js";

export interface RideMusicQueueProps {
  readonly queue: SoundtrackQueue;
}

const songName = (s: { title: string | null; artist: string | null }) => ({
  title: s.title ?? "Song",
  artist: s.artist ?? "Unknown artist",
});

export function RideMusicQueue({ queue }: RideMusicQueueProps) {
  const { now, upcoming } = queue;
  return (
    <section className="ride-queue" aria-label="Soundtrack">
      {now ? (
        <p className="ride-queue__now">
          <span className="ride-queue__label">Now playing</span>
          <strong>{songName(now).title}</strong>
          <span className="ride-queue__artist">{songName(now).artist}</span>
          <span className="ride-queue__time">
            {formatClock(now.secondsLeft)} left
          </span>
        </p>
      ) : (
        <p className="ride-queue__none">No song is playing right now.</p>
      )}
      {upcoming.length > 0 ? (
        <ol className="ride-queue__list" aria-label="Coming up">
          {upcoming.slice(0, 5).map((s) => (
            <li key={`${s.trackId}@${s.startsInSeconds}`}>
              <span className="ride-queue__song">
                <strong>{songName(s).title}</strong>
                <span className="ride-queue__artist">{songName(s).artist}</span>
              </span>
              <span className="ride-queue__meta">
                {TIER_LABELS[s.tier]} · in {formatClock(s.startsInSeconds)}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
