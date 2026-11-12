/**
 * The Soundtrack: a timeline of tracks on the Workout clock, built from the
 * Energy Tiers of the Workout and the Music Sources of the chosen Genre. Pure
 * logic; the Ride drives a music provider from it.
 */
import { zoneOf } from "./zones.js";

export type EnergyTier = "easy" | "steady" | "hard" | "all-out";

export interface Track {
  readonly id: string;
  readonly durationSeconds: number;
}

/** The tracks of the Music Source for each Energy Tier of one Genre. */
export type MusicSources = Readonly<Record<EnergyTier, readonly Track[]>>;

/** A tier change shorter than this is absorbed into its neighbour. */
export const MIN_TIER_SEGMENT_SECONDS = 60;

/** The tier used when a Workout gives no usable Zone. */
export const FALLBACK_TIER: EnergyTier = "steady";

export interface TierSegment {
  readonly tier: EnergyTier;
  readonly startSecond: number;
  readonly endSecond: number;
}

export interface SoundtrackEntry {
  readonly trackId: string;
  readonly tier: EnergyTier;
  readonly startSecond: number;
  /** Where the track stops on the Workout clock: its end, or the tier boundary. */
  readonly endSecond: number;
  /** True when the track is cut at the tier boundary before it ends. */
  readonly cut: boolean;
}

const tierOfZone = (zone: number): EnergyTier =>
  zone <= 1 ? "easy" : zone === 2 ? "steady" : zone <= 4 ? "hard" : "all-out";

/**
 * The tier segments of a Workout from its planned percent of FTP per second
 * (the Intensity Adjustment is never part of it). A segment shorter than
 * MIN_TIER_SEGMENT_SECONDS joins the segment before it, or after it when it
 * is first; the shortest goes first, the earliest on a tie.
 */
export function tierSegments(
  percent: readonly number[] | null,
  durationSeconds: number,
): TierSegment[] {
  if (!percent || percent.length === 0 || durationSeconds <= 0)
    return [
      { tier: FALLBACK_TIER, startSecond: 0, endSecond: durationSeconds },
    ];
  let segments: TierSegment[] = [];
  percent.forEach((p, second) => {
    const tier = tierOfZone(zoneOf(p));
    const last = segments[segments.length - 1];
    if (last?.tier === tier)
      segments[segments.length - 1] = { ...last, endSecond: second + 1 };
    else segments.push({ tier, startSecond: second, endSecond: second + 1 });
  });
  for (;;) {
    let shortest = -1;
    segments.forEach((seg, i) => {
      const length = seg.endSecond - seg.startSecond;
      if (length >= MIN_TIER_SEGMENT_SECONDS) return;
      const best = segments[shortest];
      if (!best || length < best.endSecond - best.startSecond) shortest = i;
    });
    if (shortest < 0 || segments.length === 1) return segments;
    const seg = segments[shortest];
    const into = shortest > 0 ? shortest - 1 : 1;
    const host = segments[into];
    if (!seg || !host) return segments;
    const merged: TierSegment = {
      tier: host.tier,
      startSecond: Math.min(host.startSecond, seg.startSecond),
      endSecond: Math.max(host.endSecond, seg.endSecond),
    };
    const rest = segments.filter((_, i) => i !== shortest && i !== into);
    rest.splice(Math.min(shortest, into), 0, merged);
    segments = [];
    for (const s of rest) {
      const last = segments[segments.length - 1];
      if (last?.tier === s.tier)
        segments[segments.length - 1] = { ...last, endSecond: s.endSecond };
      else segments.push(s);
    }
  }
}

export interface BuildSoundtrackInput {
  readonly segments: readonly TierSegment[];
  readonly sources: MusicSources;
  /** Tracks already played or planned, never used again. */
  readonly exclude: ReadonlySet<string>;
  /** Build only from this Workout second on. */
  readonly fromSecond: number;
  /** A track already playing that carries on when its tier still holds. */
  readonly continuing?:
    | undefined
    | {
        readonly trackId: string;
        readonly tier: EnergyTier;
        readonly remainingSeconds: number;
      };
}

/**
 * Fills each tier segment in order from its Music Source. Tracks play to their
 * end; the last one in a segment is cut at the boundary. A tier whose source
 * runs out of unused tracks stays silent for the rest of its segment.
 */
export function buildSoundtrack(
  input: BuildSoundtrackInput,
): SoundtrackEntry[] {
  const used = new Set(input.exclude);
  const entries: SoundtrackEntry[] = [];
  let carry = input.continuing;
  for (const seg of input.segments) {
    if (seg.endSecond <= input.fromSecond) continue;
    let t = Math.max(seg.startSecond, input.fromSecond);
    while (t < seg.endSecond) {
      let trackId: string;
      let length: number;
      if (carry && carry.tier === seg.tier) {
        trackId = carry.trackId;
        length = Math.max(1, carry.remainingSeconds);
        carry = undefined;
      } else {
        const next = input.sources[seg.tier].find(
          (track) => !used.has(track.id) && track.durationSeconds > 0,
        );
        if (!next) break;
        trackId = next.id;
        length = next.durationSeconds;
      }
      used.add(trackId);
      const end = Math.min(t + length, seg.endSecond);
      entries.push({
        trackId,
        tier: seg.tier,
        startSecond: t,
        endSecond: end,
        cut: t + length > seg.endSecond,
      });
      t = end;
    }
    carry = undefined;
  }
  return entries;
}

/** The tier the Workout is in at a second. */
export function tierAt(
  segments: readonly TierSegment[],
  second: number,
): EnergyTier | null {
  return (
    segments.find((s) => s.startSecond <= second && second < s.endSecond)
      ?.tier ?? null
  );
}
