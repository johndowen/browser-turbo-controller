import { zoneOf } from "./zones.js";

export type EnergyTier = "easy" | "steady" | "hard" | "all-out";

export interface Track {
  readonly id: string;
  readonly durationSeconds: number;
  readonly title?: string;
  readonly artist?: string;
}

export type MusicSources = Readonly<Record<EnergyTier, readonly Track[]>>;

const MIN_TIER_SEGMENT_SECONDS = 60;

const FALLBACK_TIER: EnergyTier = "steady";

export interface TierSegment {
  readonly tier: EnergyTier;
  readonly startSecond: number;
  readonly endSecond: number;
}

export interface SoundtrackEntry {
  readonly trackId: string;
  readonly tier: EnergyTier;
  readonly startSecond: number;
  readonly endSecond: number;
  readonly cut: boolean;
}

const tierOfZone = (zone: number): EnergyTier =>
  zone <= 1 ? "easy" : zone === 2 ? "steady" : zone <= 4 ? "hard" : "all-out";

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
  readonly exclude: ReadonlySet<string>;
  readonly fromSecond: number;
  readonly continuing?:
    | undefined
    | {
        readonly trackId: string;
        readonly tier: EnergyTier;
        readonly remainingSeconds: number;
      };
}

function replayChoice(
  playable: readonly Track[],
  used: ReadonlySet<string>,
): Track | undefined {
  const order = [...used];
  const justFinished = order[order.length - 1];
  const age = (track: Track) => order.indexOf(track.id);
  const others = playable.filter((track) => track.id !== justFinished);
  const pool = others.length > 0 ? others : playable;
  return pool.reduce<Track | undefined>(
    (oldest, track) => (!oldest || age(track) < age(oldest) ? track : oldest),
    undefined,
  );
}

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
        const playable = input.sources[seg.tier].filter(
          (track) => track.durationSeconds > 0,
        );
        const next =
          playable.find((track) => !used.has(track.id)) ??
          replayChoice(playable, used);
        if (!next) break;
        trackId = next.id;
        length = next.durationSeconds;
      }
      used.delete(trackId);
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

export function tierAt(
  segments: readonly TierSegment[],
  second: number,
): EnergyTier | null {
  return (
    segments.find((s) => s.startSecond <= second && second < s.endSecond)
      ?.tier ?? null
  );
}
