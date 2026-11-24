// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup

import {
  COACH_LINE_MARK,
  parseCoachLine,
  type StepCoach,
  type TalkLevel,
} from "./workoutCoach.js";

export type TargetUnit = "%" | "w";

export type Target =
  | {
      readonly kind: "steady";
      readonly value: number;
      readonly unit: TargetUnit;
    }
  | {
      readonly kind: "ramp";
      readonly from: number;
      readonly to: number;
      readonly unit: TargetUnit;
    };

export type HeartRateTarget = {
  readonly kind: "zone" | "lthr" | "bpm";
  readonly from: number;
  readonly to: number;
  readonly targetBpm: number | null;
};

const START_ANCHORS: readonly (readonly [number, number])[] = [
  [70.5, 50],
  [85.5, 65],
  [92, 83],
  [97, 98],
];
const FALLBACK_START_PERCENT = 65;
const MIN_HEART_RATE_STEP_SECONDS = 600;
const ZONE_BAND_PERCENT: readonly (readonly [number, number])[] = [
  [60, 81],
  [81, 90],
  [90, 94],
  [94, 100],
];

const zoneBand = (zone: number): readonly [number, number] =>
  ZONE_BAND_PERCENT[zone - 1] ?? [60, 81];

function heartRateZoneOfPercent(percent: number): number {
  if (percent < 81) return 1;
  if (percent < 90) return 2;
  if (percent < 94) return 3;
  if (percent < 100) return 4;
  return 5;
}

export function heartRateZoneOfBpm(
  bpm: number,
  thr: number | null,
): number | null {
  if (thr === null || thr <= 0) return null;
  return heartRateZoneOfPercent((bpm / thr) * 100);
}

function startPercentFor(heartRatePercent: number): number {
  const first = START_ANCHORS[0];
  const last = START_ANCHORS[START_ANCHORS.length - 1];
  if (!first || !last) return FALLBACK_START_PERCENT;
  if (heartRatePercent <= first[0]) return first[1];
  if (heartRatePercent >= last[0]) return last[1];
  for (let i = 1; i < START_ANCHORS.length; i++) {
    const lower = START_ANCHORS[i - 1];
    const upper = START_ANCHORS[i];
    if (!lower || !upper || heartRatePercent > upper[0]) continue;
    const fraction = (heartRatePercent - lower[0]) / (upper[0] - lower[0]);
    return lower[1] + fraction * (upper[1] - lower[1]);
  }
  return last[1];
}

export function heartRateTargetText(h: HeartRateTarget): string {
  if (h.kind === "zone")
    return h.from === h.to ? `Z${h.from} HR` : `Z${h.from}-Z${h.to} HR`;
  if (h.kind === "lthr")
    return h.from === h.to ? `${h.from}% LTHR` : `${h.from}-${h.to}% LTHR`;
  return h.from === h.to ? `${h.from}bpm` : `${h.from}-${h.to}bpm`;
}

export interface WorkoutStep {
  readonly line: number;
  readonly label: string;
  readonly durationSeconds: number;
  readonly target: Target;
  readonly heartRate?: HeartRateTarget;
  readonly coach?: StepCoach;
  readonly repetition: {
    readonly index: number;
    readonly count: number;
  } | null;
}

export interface Workout {
  readonly steps: readonly WorkoutStep[];
  readonly talk?: TalkLevel;
}

export interface WorkoutError {
  readonly line: number;
  readonly message: string;
}

export type ParseResult =
  | { readonly ok: true; readonly workout: Workout }
  | { readonly ok: false; readonly errors: readonly WorkoutError[] };

const MAX_STEP_SECONDS = 12 * 3600;

function parseDuration(text: string): number | null {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(text);
  if (!m || text === "") return null;
  const seconds =
    Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return seconds > 0 && seconds <= MAX_STEP_SECONDS ? seconds : null;
}

const unitOf = (text: string): TargetUnit =>
  text.toLowerCase() === "w" ? "w" : "%";

type Parsed = { target: Target; heartRate?: HeartRateTarget };

const NUM = "(\\d+(?:\\.\\d+)?)";
const rangeOf = (suffix: string) =>
  new RegExp(`^${NUM}(?:\\s*-\\s*${NUM})?\\s*${suffix}$`, "i");

export function startingPercentForBpm(bpm: number, thr: number | null): number {
  return thr === null
    ? FALLBACK_START_PERCENT
    : startPercentFor((bpm / thr) * 100);
}

function bpmFor(percent: number, thr: number | null): number | null {
  return thr === null ? null : Math.round((percent * thr) / 100);
}

function parseHeartRate(
  isRamp: boolean,
  text: string,
  durationSeconds: number,
  thr: number | null,
): Parsed | string | null {
  const zone = /^Z(\d)(?:\s*-\s*Z(\d))?\s+HR$/i.exec(text);
  const lthr = rangeOf("%\\s*LTHR").exec(text);
  const bpm = rangeOf("bpm").exec(text);
  if (rangeOf("%\\s*HR").test(text))
    return `"${text}" cannot work: the app keeps no max heart rate. Use a percent of Threshold Heart Rate, like 82-87% LTHR, or bpm, like 140bpm`;
  if (!zone && !lthr && !bpm) return null;
  if (isRamp)
    return `A Heart-rate Step is always steady: write "${text}" without the word ramp`;
  let heartRate: HeartRateTarget;
  let midPercent: number | null;
  if (zone) {
    const a = Number(zone[1]);
    const b = Number(zone[2] ?? zone[1]);
    if (a < 1 || b < a || b > 5)
      return `"${text}" is not a heart-rate zone: write Z1 to Z4, like Z2 HR or Z1-Z2 HR`;
    if (b === 5)
      return `Zone 5 (${text}) cannot be held: heart rate at or above threshold cannot be held by adjusting power. Write Z4 HR or lower`;
    midPercent = (zoneBand(a)[0] + zoneBand(b)[1]) / 2;
    heartRate = {
      kind: "zone",
      from: a,
      to: b,
      targetBpm: bpmFor(midPercent, thr),
    };
  } else if (lthr) {
    const a = Number(lthr[1]);
    const b = Number(lthr[2] ?? lthr[1]);
    if (b < a) return `"${text}" runs backwards: write the lower number first`;
    midPercent = (a + b) / 2;
    if (heartRateZoneOfPercent(midPercent) === 5)
      return `${text} is Zone 5: heart rate at or above threshold cannot be held by adjusting power. Write a percent below 100% LTHR`;
    heartRate = {
      kind: "lthr",
      from: a,
      to: b,
      targetBpm: bpmFor(midPercent, thr),
    };
  } else if (bpm) {
    const a = Number(bpm[1]);
    const b = Number(bpm[2] ?? bpm[1]);
    if (b < a) return `"${text}" runs backwards: write the lower number first`;
    const mid = Math.round((a + b) / 2);
    heartRate = { kind: "bpm", from: a, to: b, targetBpm: mid };
    midPercent = thr === null ? null : (mid / thr) * 100;
    if (midPercent !== null && heartRateZoneOfPercent(midPercent) === 5)
      return `${text} is at or above your Threshold Heart Rate (Zone 5): heart rate at or above threshold cannot be held by adjusting power. Write a lower heart rate`;
  } else {
    return null;
  }
  if (durationSeconds < MIN_HEART_RATE_STEP_SECONDS)
    return "A Heart-rate Step must be at least 10 minutes: heart rate takes a minute or two to answer a change in power. Write -10m or longer, or use a power target";
  const value =
    midPercent === null ? FALLBACK_START_PERCENT : startPercentFor(midPercent);
  return { target: { kind: "steady", value, unit: "%" }, heartRate };
}

function parseTarget(isRamp: boolean, text: string): Target | string {
  if (isRamp) {
    const r = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*(%|w)$/i.exec(text);
    if (!r) return 'A ramp looks like "ramp 30-80%" or "ramp 100-200w"';
    return {
      kind: "ramp",
      from: Number(r[1]),
      to: Number(r[2]),
      unit: unitOf(r[3]!),
    };
  }
  const unsupportedTarget = (what: string) =>
    `${what} targets (${text}) are not supported: a Step's target is a percent of FTP, watts or a heart rate, like 58%, 250w, Z2 HR, 82-87% LTHR or 140bpm`;
  if (/^\d+(?:\.\d+)?\s*rpm$/i.test(text)) return unsupportedTarget("Cadence");
  if (/^\d+(?:\.\d+)?\s*hr$/i.test(text))
    return unsupportedTarget("Heart rate");
  if (/^\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*(%|w)$/i.test(text)) {
    return `A range needs the word ramp: write it as ramp ${text.replace(/\s+/g, "")}`;
  }
  const t = /^(\d+(?:\.\d+)?)\s*(%|w)$/i.exec(text);
  if (!t)
    return `"${text}" is not a target (try 58%, 250w, Z2 HR, 82-87% LTHR or 140bpm)`;
  return { kind: "steady", value: Number(t[1]), unit: unitOf(t[2]!) };
}

type ParsedStep = Omit<WorkoutStep, "repetition">;

export function parseWorkout(
  text: string,
  thresholdHeartRate: number | null = null,
): ParseResult {
  const steps: WorkoutStep[] = [];
  const errors: WorkoutError[] = [];
  let label = "";
  let talk: TalkLevel | undefined;
  let lastStep: { coach?: StepCoach; durationSeconds: number } | null = null;
  let block: {
    line: number;
    count: number;
    steps: ParsedStep[];
    nested?: boolean;
  } | null = null;

  const closeBlock = () => {
    if (!block) return;
    if (block.steps.length === 0 && !block.nested) {
      errors.push({
        line: block.line,
        message: `Repeat ${block.count}x has no Steps below it`,
      });
    }
    for (let index = 1; index <= block.count; index++) {
      for (const step of block.steps) {
        steps.push({
          ...step,
          repetition: block.count > 1 ? { index, count: block.count } : null,
        });
      }
    }
    block = null;
  };

  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const trimmed = raw.trim();
    if (trimmed === "") {
      closeBlock();
      lastStep = null;
      return;
    }

    if (trimmed.startsWith(COACH_LINE_MARK)) {
      const coachLine = parseCoachLine(trimmed);
      if (typeof coachLine === "string") {
        errors.push({ line, message: coachLine });
        return;
      }
      if (coachLine.kind === "talk") {
        if (lastStep) {
          lastStep.coach = {
            cues: lastStep.coach?.cues ?? [],
            talk: coachLine.talk,
          };
        } else if (steps.length === 0 && !block) talk = coachLine.talk;
        else
          errors.push({
            line,
            message: "A talk line belongs directly under a Step",
          });
        return;
      }
      if (!lastStep) {
        errors.push({
          line,
          message: "A Coach line belongs directly under a Step",
        });
        return;
      }
      const when = coachLine.cue.when;
      if (
        (when.kind === "after" || when.kind === "before") &&
        when.seconds >= lastStep.durationSeconds
      ) {
        errors.push({
          line,
          message: `${when.kind} ${when.seconds}s does not fit inside this ${lastStep.durationSeconds}s Step`,
        });
        return;
      }
      lastStep.coach = {
        cues: [...(lastStep.coach?.cues ?? []), coachLine.cue],
        talk: lastStep.coach?.talk ?? null,
      };
      return;
    }

    if (!trimmed.startsWith("-")) {
      lastStep = null;
      const repeat = /(^|\s)(\d+)x(?=\s|$)/i.exec(trimmed);
      if (repeat && block && block.steps.length === 0) {
        block.nested = true;
        errors.push({
          line,
          message:
            "Repeats cannot be nested: this repeat sits inside another. Write each repeat as its own block.",
        });
      }
      closeBlock();
      if (!repeat) {
        label = trimmed;
        return;
      }
      const count = Number(repeat[2]);
      const rest = trimmed.replace(repeat[0], " ").trim();
      if (rest) label = rest;
      if (count < 1) {
        errors.push({ line, message: "A repeat count must be at least 1" });
        return;
      }
      block = { line, count, steps: [] };
      return;
    }

    lastStep = null;
    const parts = /^(\S+)\s+(?:(ramp)\s+)?(.+)$/i.exec(
      trimmed.replace(/^-\s*/, ""),
    );
    if (!parts) {
      errors.push({
        line,
        message: 'Expected "-<duration> <target>", for example -10m 58%',
      });
      return;
    }
    const durationSeconds = parseDuration(parts[1]!);
    if (durationSeconds === null) {
      errors.push({
        line,
        message: `"${parts[1]}" is not a duration (try 30s, 10m, 1h or 1m30s)`,
      });
      return;
    }
    const isRamp = parts[2] !== undefined;
    const targetText = parts[3] ?? "";
    const heart = parseHeartRate(
      isRamp,
      targetText,
      durationSeconds,
      thresholdHeartRate,
    );
    let parsed: Parsed | string;
    if (heart !== null) {
      parsed = heart;
    } else {
      const power = parseTarget(isRamp, targetText);
      parsed = typeof power === "string" ? power : { target: power };
    }
    if (typeof parsed === "string") {
      errors.push({ line, message: parsed });
      return;
    }
    const step: ParsedStep = { line, label, durationSeconds, ...parsed };
    if (block) block.steps.push(step);
    const single = { ...step, repetition: null };
    if (!block) steps.push(single);
    lastStep = block ? step : single;
  });
  closeBlock();

  if (steps.length === 0 && errors.length === 0) {
    errors.push({ line: 1, message: "The Workout has no Steps" });
  }
  if (errors.length > 0)
    return { ok: false, errors: errors.sort((a, b) => a.line - b.line) };
  return { ok: true, workout: talk ? { steps, talk } : { steps } };
}

export interface PlannedStep extends WorkoutStep {
  readonly startSeconds: number;
}

export interface Plan {
  readonly steps: readonly PlannedStep[];
  readonly durationSeconds: number;
  readonly stepAt: readonly number[];
  readonly watts: readonly number[] | null;
  readonly percent: readonly number[] | null;
  readonly talk: TalkLevel | null;
}

function endsOf(target: Target): [number, number] {
  return target.kind === "ramp"
    ? [target.from, target.to]
    : [target.value, target.value];
}

export function planWorkout(workout: Workout, ftp: number | null): Plan {
  const steps: PlannedStep[] = [];
  const stepAt: number[] = [];
  const watts: number[] = [];
  const percent: number[] = [];
  let percentKnown = true;

  workout.steps.forEach((step, index) => {
    steps.push({ ...step, startSeconds: stepAt.length });
    const [a, b] = endsOf(step.target);
    const isWatts = step.target.unit === "w";
    if (isWatts && ftp === null) percentKnown = false;
    for (let s = 0; s < step.durationSeconds; s++) {
      const value = a + ((b - a) * (s + 0.5)) / step.durationSeconds;
      stepAt.push(index);
      if (ftp !== null) watts.push(isWatts ? value : (value * ftp) / 100);
      if (ftp !== null) percent.push(isWatts ? (value / ftp) * 100 : value);
      else if (!isWatts) percent.push(value);
    }
  });

  return {
    steps,
    durationSeconds: stepAt.length,
    stepAt,
    watts: ftp === null ? null : watts,
    percent: percentKnown ? percent : null,
    talk: workout.talk ?? null,
  };
}
