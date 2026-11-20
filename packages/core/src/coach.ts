import {
  type CoachLineKind,
  type CoachStyle,
  coachPool,
  DEFAULT_COACH_STYLE,
} from "./coachPhrases.js";
import { COACH_TUNING } from "./coachSettings.js";
import { type LapTableRow, lapTable } from "./lapTable.js";
import type { RideSample, RideState } from "./ride.js";
import { type WrittenCue, writtenTimes } from "./workoutCoach.js";

export type CoachCueKind = "heads-up" | CoachLineKind;

export interface CoachCue {
  readonly stepIndex: number;
  readonly text: string;
  readonly kind: CoachCueKind;
  readonly key: string;
  readonly silent?: boolean;
  readonly own?: boolean;
}

export interface CoachHistory {
  readonly announced: ReadonlySet<number>;
  readonly said: ReadonlySet<string>;
  readonly spoken: ReadonlySet<string>;
  readonly lastAt: number | null;
  readonly lastText: string | null;
  readonly count: number;
  readonly cadenceWasLow: boolean;
}

export function newCoachHistory(): CoachHistory {
  return {
    announced: new Set(),
    said: new Set(),
    spoken: new Set(),
    lastAt: null,
    lastText: null,
    count: 0,
    cadenceWasLow: false,
  };
}

function cadenceWasLowAfter(history: CoachHistory, cue: CoachCue): boolean {
  if (cue.kind === "cadenceLow" || cue.kind === "cadenceVeryLow") return true;
  if (cue.kind === "cadenceGood") return false;
  return history.cadenceWasLow;
}

export function afterCue(
  history: CoachHistory,
  cue: CoachCue,
  seconds: number,
): CoachHistory {
  if (cue.silent)
    return { ...history, said: new Set([...history.said, cue.key]) };
  return {
    announced:
      cue.kind === "heads-up"
        ? new Set([...history.announced, cue.stepIndex])
        : history.announced,
    said: new Set([...history.said, cue.key]),
    spoken: new Set([...history.spoken, cue.text]),
    lastAt: seconds,
    lastText: cue.text,
    count: history.count + 1,
    cadenceWasLow: cadenceWasLowAfter(history, cue),
  };
}

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

const mean = (values: readonly number[]) =>
  values.reduce((a, b) => a + b, 0) / values.length;

const isHard = (row: LapTableRow) =>
  !row.skipped && row.targetToPercent >= COACH_TUNING.hardStepFromPercentOfFtp;

function pick(
  kinds: readonly CoachLineKind[],
  history: CoachHistory,
  style: CoachStyle,
): string | null {
  const withQuotes =
    history.count % COACH_TUNING.quoteEveryNthCue ===
    COACH_TUNING.quoteEveryNthCue - 1;
  const lines = [
    ...new Set(kinds.flatMap((k) => coachPool(k, style, withQuotes))),
  ];
  const unused = lines.filter((l) => !history.spoken.has(l));
  return unused[history.count % unused.length] ?? null;
}

function cueOf(
  stepIndex: number,
  kinds: readonly CoachLineKind[],
  key: string,
  history: CoachHistory,
  style: CoachStyle,
  kind: CoachCueKind = kinds[0] ?? "praise",
): CoachCue | null {
  if (history.said.has(key)) return null;
  const text = pick(kinds, history, style);
  return text === null
    ? { stepIndex, kind, key, text: "", silent: true }
    : { stepIndex, kind, key, text };
}

export function coachHeadsUp(
  state: RideState,
  history: CoachHistory,
  style: CoachStyle = DEFAULT_COACH_STYLE,
): CoachCue | null {
  if (state.phase !== "riding") return null;
  if (state.workoutSeconds >= state.plan.durationSeconds) return null;
  const rows = lapTable(state);
  const current = rows.find((r) => r.status === "current");
  const next = current ? rows[current.stepIndex + 1] : undefined;
  if (
    !current ||
    !next ||
    !isHard(next) ||
    history.announced.has(next.stepIndex)
  )
    return null;
  const left =
    current.startSeconds + current.durationSeconds - state.workoutSeconds;
  if (left > COACH_TUNING.lookaheadSeconds || left <= 0) return null;
  return cueOf(
    next.stepIndex,
    ["headsUp"],
    `heads-up:${next.stepIndex}`,
    history,
    style,
    "heads-up",
  );
}

interface Signals {
  readonly cadence: number | null;
  readonly heartPercent: number | null;
  readonly powerRatio: number | null;
}

function signals(
  threshold: number | null,
  recent: readonly RideSample[],
): Signals {
  const cadences = recent.flatMap((s) =>
    s.cadence !== null && s.cadence > 0 ? [s.cadence] : [],
  );
  const beats = recent.flatMap((s) =>
    s.heartRate === null ? [] : [s.heartRate],
  );
  const target = recent.length > 0 ? mean(recent.map((s) => s.target)) : 0;
  return {
    cadence: cadences.length > 0 ? median(cadences) : null,
    heartPercent:
      threshold && beats.length > 0 ? (median(beats) / threshold) * 100 : null,
    powerRatio:
      target > 0 && recent.length > 0
        ? median(recent.map((s) => s.power)) / target
        : null,
  };
}

function heartKind(percent: number): CoachLineKind | null {
  const t = COACH_TUNING;
  if (percent >= t.heartRateOverThresholdFromPercent)
    return "heartOverThreshold";
  if (percent >= t.heartRateAtThresholdFromPercent) return "heartAtThreshold";
  if (percent >= t.heartRateZoneFiveFromPercent) return "heartZoneFive";
  if (percent >= t.heartRateZoneFourFromPercent) return "heartZoneFour";
  return null;
}

function zoneKind(percentOfFtp: number): CoachLineKind {
  const t = COACH_TUNING;
  if (percentOfFtp < t.tempoFromPercentOfFtp) return "zoneEndurance";
  if (percentOfFtp < t.sweetSpotFromPercentOfFtp) return "zoneTempo";
  if (percentOfFtp < t.thresholdFromPercentOfFtp) return "zoneSweetSpot";
  if (percentOfFtp < t.vo2FromPercentOfFtp) return "zoneThreshold";
  return "zoneVo2";
}

function sessionKind(last: boolean, secondHalf: boolean): CoachLineKind {
  if (last) return "sessionLast";
  if (secondHalf) return "sessionSecondHalf";
  return "sessionStart";
}

function cadenceKind(cadence: number, wasLow: boolean): CoachLineKind | null {
  const t = COACH_TUNING;
  if (cadence < t.cadenceVeryLowUnder) return "cadenceVeryLow";
  if (cadence < t.cadenceLowUnder) return "cadenceLow";
  if (cadence > t.cadenceHighOver) return "cadenceHigh";
  return wasLow ? "cadenceGood" : null;
}

const COUNTDOWN_KIND: Record<number, CoachLineKind> = {
  60: "lastMinute",
  30: "lastThirty",
  10: "lastTen",
  5: "lastFive",
};

interface DueWritten {
  readonly time: number;
  readonly stepIndex: number;
  readonly index: number;
  readonly cue: WrittenCue;
}

function writtenCues(state: RideState, rows: readonly LapTableRow[]) {
  return rows.flatMap((row) => {
    if (row.skipped) return [];
    const cues = state.plan.steps[row.stepIndex]?.coach?.cues ?? [];
    return cues.flatMap((cue, index): DueWritten[] =>
      writtenTimes(cue, row.startSeconds, row.durationSeconds).map((time) => ({
        time,
        stepIndex: row.stepIndex,
        index,
        cue,
      })),
    );
  });
}

const writtenKey = (w: DueWritten) =>
  `written:${w.stepIndex}:${w.index}:${w.time}`;

function writtenDue(
  state: RideState,
  history: CoachHistory,
  rows: readonly LapTableRow[],
  style: CoachStyle,
): CoachCue | null {
  const now = state.workoutSeconds;
  const due = writtenCues(state, rows)
    .filter(
      (w) =>
        w.time <= now &&
        now - w.time < COACH_TUNING.writtenWindowSeconds &&
        !history.said.has(writtenKey(w)),
    )
    .sort((a, b) => a.time - b.time)[0];
  if (!due) return null;
  const key = writtenKey(due);
  if (due.cue.say.kind === "stock")
    return cueOf(
      due.stepIndex,
      [due.cue.say.line],
      key,
      history,
      style,
      due.cue.say.line,
    );
  const text = due.cue.say.text;
  if (text === history.lastText)
    return {
      stepIndex: due.stepIndex,
      kind: "praise",
      key,
      text: "",
      silent: true,
    };
  return { stepIndex: due.stepIndex, kind: "praise", key, text, own: true };
}

function writtenAhead(
  state: RideState,
  history: CoachHistory,
  rows: readonly LapTableRow[],
): boolean {
  const now = state.workoutSeconds;
  return writtenCues(state, rows).some(
    (w) =>
      w.time > now &&
      w.time - now <= COACH_TUNING.writtenGuardSeconds &&
      !history.said.has(writtenKey(w)),
  );
}

export function coachCue(
  state: RideState,
  history: CoachHistory,
  thresholdHeartRate: number | null = null,
  style: CoachStyle = DEFAULT_COACH_STYLE,
): CoachCue | null {
  const silences: CoachCue[] = [];
  const cue = decide(state, history, thresholdHeartRate, style, silences);
  return cue ?? silences[0] ?? null;
}

function decide(
  state: RideState,
  history: CoachHistory,
  thresholdHeartRate: number | null,
  style: CoachStyle,
  silences: CoachCue[],
): CoachCue | null {
  if (state.phase !== "riding") return null;
  const allRows = lapTable(state);
  const written = writtenDue(state, history, allRows, style);
  if (written?.silent) silences.push(written);
  else if (written) return written;
  if (writtenAhead(state, history, allRows)) return null;
  const headsUp = coachHeadsUp(state, history, style);
  if (headsUp?.silent) silences.push(headsUp);
  else if (headsUp) return headsUp;
  const t = COACH_TUNING;
  const now = state.workoutSeconds;
  const rows = allRows;
  const recent = state.samples.filter(
    (s) => s.workoutSecond >= now - t.smoothingSeconds,
  );
  const sig = signals(thresholdHeartRate, recent);

  const ended = rows.find((r) => {
    const end = r.startSeconds + r.durationSeconds;
    return isHard(r) && now >= end && now < end + t.releaseWindowSeconds;
  });
  if (ended) {
    const kinds: CoachLineKind[] = ["release"];
    if (sig.heartPercent !== null) kinds.push("releaseHeart");
    if (sig.cadence !== null) kinds.push("releaseCadence");
    const cue = cueOf(
      ended.stepIndex,
      kinds,
      `release:${ended.stepIndex}`,
      history,
      style,
      "release",
    );
    if (cue && !cue.silent) return cue;
    if (cue) silences.push(cue);
  }

  const current = rows.find((r) => r.status === "current");
  if (!current) return null;
  const i = current.stepIndex;
  const sinceLast =
    history.lastAt === null ? Number.POSITIVE_INFINITY : now - history.lastAt;
  const left = current.startSeconds + current.durationSeconds - now;
  const intoStep = now - current.startSeconds;
  const factor =
    t.talkGapFactor[
      state.plan.steps[i]?.coach?.talk ?? state.plan.talk ?? "normal"
    ];
  const gap = {
    minimum: t.minimumGapSeconds * factor,
    situation: t.situationGapSeconds * factor,
    praise: t.praiseGapSeconds * factor,
  };
  const say = (kinds: readonly CoachLineKind[], key: string) => {
    const cue = cueOf(i, kinds, key, history, style);
    if (cue?.silent) {
      silences.push(cue);
      return null;
    }
    return cue;
  };

  if (!isHard(current)) {
    if (
      sinceLast < gap.minimum ||
      intoStep < t.quietAtStepStartSeconds ||
      sig.powerRatio === null ||
      sig.powerRatio < t.powerBelowTargetUnder
    )
      return null;
    const zone = say([zoneKind(current.targetToPercent)], `zone:${i}`);
    if (zone && current.targetToPercent >= t.tempoFromPercentOfFtp) return zone;
    return now - (history.lastAt ?? 0) >= gap.praise
      ? say(["praise"], `praise:${now}`)
      : null;
  }

  if (sinceLast >= t.countdownGapSeconds) {
    const mark = t.countdownMarks.find(
      (m) =>
        m < current.durationSeconds &&
        left <= m &&
        left > m - t.countdownWindowSeconds &&
        !history.said.has(`countdown:${i}:${m}`),
    );
    if (mark !== undefined) {
      const kind = COUNTDOWN_KIND[mark];
      if (kind) return say([kind], `countdown:${i}:${mark}`);
    }
  }
  if (sinceLast < gap.minimum) return null;

  const hardRows = rows.filter(isHard);
  const hardIndex = hardRows.findIndex((r) => r.stepIndex === i);
  const total = hardRows.length;
  if (intoStep >= t.sessionStartAfterSeconds) {
    const last = total > 1 && hardIndex === total - 1;
    const secondHalf =
      total > 1 && current.startSeconds >= state.plan.durationSeconds / 2;
    const cue = say([sessionKind(last, secondHalf)], `session:${i}`);
    if (cue) return cue;
  }

  if (intoStep < t.quietAtStepStartSeconds) return null;
  if (sinceLast < gap.situation) return null;

  const minute = Math.floor(intoStep / t.repeatAfterSeconds);
  const belowWindow = Math.floor(minute / t.powerBelowEveryWindows);
  const hasAll =
    sig.cadence !== null &&
    sig.heartPercent !== null &&
    sig.powerRatio !== null;
  const heart = sig.heartPercent === null ? null : heartKind(sig.heartPercent);
  const onTarget =
    sig.powerRatio !== null &&
    sig.powerRatio >= t.powerOnTargetFrom &&
    sig.powerRatio <= t.powerOnTargetTo;

  const previous = hardRows[hardIndex - 1];
  if (previous?.averagePower != null && intoStep >= t.weakerCheckAfterSeconds) {
    const mine = state.samples.filter(
      (s) => s.workoutSecond >= current.startSeconds,
    );
    if (
      mine.length > 0 &&
      mean(mine.map((s) => s.power)) <
        previous.averagePower * t.weakerIntervalUnder
    ) {
      const cue = say(["sessionWeaker"], `weaker:${i}:${minute}`);
      if (cue) return cue;
    }
  }

  if (sig.powerRatio !== null && sig.powerRatio < t.powerBelowTargetUnder) {
    const cue =
      hasAll && heart !== null
        ? say(["togetherFading"], `fading:${i}:${belowWindow}`)
        : null;
    const below = cue ?? say(["powerBelow"], `power-below:${i}:${belowWindow}`);
    if (below) return below;
  }

  if (sig.cadence !== null) {
    const kind = cadenceKind(sig.cadence, history.cadenceWasLow);
    if (kind) {
      const cue = say([kind], `${kind}:${i}:${minute}`);
      if (cue) return cue;
    }
  }

  if (heart) {
    const cue = say([heart], `${heart}:${i}:${minute}`);
    if (cue) return cue;
  }

  if (total > 1 && now >= state.plan.durationSeconds / 2) {
    const cue = say(["sessionHalfway"], "halfway");
    if (cue) return cue;
  }

  if (sig.heartPercent !== null && thresholdHeartRate) {
    const beats = (from: number, to: number) =>
      state.samples.flatMap((s) =>
        s.heartRate !== null && s.workoutSecond >= from && s.workoutSecond < to
          ? [s.heartRate]
          : [],
      );
    const early = beats(
      current.startSeconds,
      current.startSeconds + t.driftWindowSeconds,
    );
    const late = beats(now - t.driftWindowSeconds, now + 1);
    if (
      intoStep >= t.driftNeedsSeconds &&
      early.length > 0 &&
      late.length > 0 &&
      ((mean(late) - mean(early)) / thresholdHeartRate) * 100 >=
        t.heartRateDriftPercent
    ) {
      const cue = say(["heartDrift"], `drift:${i}:${minute}`);
      if (cue) return cue;
    }
  }

  if (onTarget) {
    const zone = say(
      [zoneKind(current.targetToPercent)],
      `zone:${i}:${minute}`,
    );
    if (zone) return zone;
    if (hasAll) {
      const hot = heart !== null;
      return say(
        [hot ? "together" : "lockedIn"],
        `${hot ? "together" : "locked"}:${i}:${minute}`,
      );
    }
    return say(["onTarget"], `on-target:${i}:${minute}`);
  }
  return null;
}
