import {
  COACH_PHRASES,
  type CoachLineKind,
  type CoachStyle,
  DEFAULT_COACH_STYLE,
} from "./coachPhrases.js";
import { COACH_TUNING } from "./coachSettings.js";
import { lapTable } from "./lapTable.js";
import type { RideState } from "./ride.js";

export const HEADS_UP_SECONDS = 10;

export type CoachCueKind = "heads-up" | CoachLineKind;

export interface CoachCue {
  readonly stepIndex: number;
  readonly text: string;
  readonly kind: CoachCueKind;
  readonly key: string;
}

function length(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const m = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return rest === 0 ? m : `${m} ${rest} seconds`;
}

export function coachHeadsUp(
  state: RideState,
  announced: ReadonlySet<number>,
): CoachCue | null {
  if (state.phase !== "riding") return null;
  if (state.workoutSeconds >= state.plan.durationSeconds) return null;
  const rows = lapTable(state);
  const current = rows.find((r) => r.status === "current");
  const next = current ? rows[current.stepIndex + 1] : undefined;
  if (!current || !next || announced.has(next.stepIndex)) return null;
  const left =
    current.startSeconds + current.durationSeconds - state.workoutSeconds;
  if (left > HEADS_UP_SECONDS || left <= 0) return null;
  const target =
    next.targetFromWatts === next.targetToWatts
      ? `${next.targetFromWatts} watts`
      : `${next.targetFromWatts} to ${next.targetToWatts} watts`;
  return {
    stepIndex: next.stepIndex,
    text: `Next: ${length(next.durationSeconds)} at ${target}`,
    kind: "heads-up",
    key: `heads-up:${next.stepIndex}`,
  };
}

export type EffortLevel = 0 | 1 | 2 | 3 | 4;

const LEVELS = [0, 1, 2, 3, 4] as const;
const levelOf = (n: number): EffortLevel => LEVELS[Math.min(4, n)] ?? 0;

export interface CoachHistory {
  readonly announced: ReadonlySet<number>;
  readonly said: ReadonlySet<string>;
  readonly recent: readonly string[];
  readonly lastAt: number | null;
  readonly lastText: string | null;
  readonly count: number;
}

export function newCoachHistory(): CoachHistory {
  return {
    announced: new Set(),
    said: new Set(),
    recent: [],
    lastAt: null,
    lastText: null,
    count: 0,
  };
}

export function afterCue(
  history: CoachHistory,
  cue: CoachCue,
  seconds: number,
): CoachHistory {
  return {
    announced:
      cue.kind === "heads-up"
        ? new Set([...history.announced, cue.stepIndex])
        : history.announced,
    said: new Set([...history.said, cue.key]),
    recent: [...history.recent, cue.text].slice(
      -COACH_TUNING.recentLinesRemembered,
    ),
    lastAt: seconds,
    lastText: cue.text,
    count: history.count + 1,
  };
}

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

const mean = (values: readonly number[]) =>
  values.reduce((a, b) => a + b, 0) / values.length;

const bandOf = (value: number, edges: readonly number[]): EffortLevel =>
  levelOf(edges.filter((edge) => value >= edge).length);

export function effortLevel(
  state: RideState,
  thresholdHeartRate: number | null = null,
): EffortLevel | null {
  const from = state.workoutSeconds - COACH_TUNING.smoothingSeconds;
  const recent = state.samples.filter((s) => s.workoutSecond >= from);
  if (recent.length === 0) return null;
  const target = mean(recent.map((s) => s.target));
  const fromPower =
    target > 0
      ? bandOf(
          median(recent.map((s) => s.power)) / target,
          COACH_TUNING.powerLevelFrom,
        )
      : 0;
  const beats = recent.flatMap((s) =>
    s.heartRate === null ? [] : [s.heartRate],
  );
  if (!thresholdHeartRate || beats.length === 0) return fromPower;
  const fromHeart = bandOf(
    (median(beats) / thresholdHeartRate) * 100,
    COACH_TUNING.heartRateLevelFromPercent,
  );
  return levelOf(Math.max(fromPower, fromHeart));
}

function pick(
  kind: CoachLineKind,
  history: CoachHistory,
  style: CoachStyle,
  fill: (line: string) => string = (line) => line,
): string {
  const lines = COACH_PHRASES[style][kind].map(fill);
  const fresh = lines.filter((l) => !history.recent.includes(l));
  const pool =
    fresh.length > 0 ? fresh : lines.filter((l) => l !== history.lastText);
  return pool[history.count % pool.length] ?? lines[0] ?? "";
}

export function coachCue(
  state: RideState,
  history: CoachHistory,
  thresholdHeartRate: number | null = null,
  style: CoachStyle = DEFAULT_COACH_STYLE,
): CoachCue | null {
  if (state.phase !== "riding") return null;
  const headsUp = coachHeadsUp(state, history.announced);
  if (headsUp) return headsUp;
  const now = state.workoutSeconds;
  const rows = lapTable(state);
  const isHard = (percent: number) =>
    percent >= COACH_TUNING.hardStepFromPercentOfFtp;
  const make = (
    stepIndex: number,
    kind: CoachLineKind,
    key: string,
    fill?: (line: string) => string,
  ): CoachCue => ({
    stepIndex,
    kind,
    key,
    text: pick(kind, history, style, fill),
  });

  const ended = rows.find((r) => {
    const end = r.startSeconds + r.durationSeconds;
    return (
      !r.skipped &&
      isHard(r.targetToPercent) &&
      now >= end &&
      now < end + COACH_TUNING.releaseWindowSeconds
    );
  });
  if (ended && !history.said.has(`release:${ended.stepIndex}`))
    return make(ended.stepIndex, "release", `release:${ended.stepIndex}`);

  const current = rows.find((r) => r.status === "current");
  if (!current) return null;
  const gapOk =
    history.lastAt === null ||
    now - history.lastAt >= COACH_TUNING.minimumGapSeconds;
  if (!gapOk) return null;
  const left = current.startSeconds + current.durationSeconds - now;
  const hard = isHard(current.targetToPercent);

  if (hard) {
    const mark = COACH_TUNING.countdownMarks.find(
      (m) =>
        left <= m &&
        left > m - COACH_TUNING.countdownWindowSeconds &&
        !history.said.has(`countdown:${current.stepIndex}:${m}`),
    );
    if (mark !== undefined)
      return make(
        current.stepIndex,
        "countdown",
        `countdown:${current.stepIndex}:${mark}`,
        (line) => line.replace("{n}", String(mark)),
      );
  }

  const intoStep = now - current.startSeconds;
  if (intoStep < COACH_TUNING.quietAtStepStartSeconds) return null;
  const level = effortLevel(state, thresholdHeartRate);
  if (level === null) return null;

  if (!hard) {
    const praiseDue =
      now - (history.lastAt ?? 0) >= COACH_TUNING.praiseGapSeconds;
    return praiseDue && level >= 2
      ? make(current.stepIndex, "praise", `praise:${now}`)
      : null;
  }

  const gap = COACH_TUNING.gapSecondsByLevel[level];
  if (gap === null || (history.lastAt !== null && now - history.lastAt < gap))
    return null;
  const kind: CoachLineKind =
    level === 4 ? "fierce" : level >= 2 ? "push" : "settle";
  return make(current.stepIndex, kind, `${kind}:${now}`);
}
