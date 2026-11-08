// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/**
 * The Workout notation: a line-based text format modelled on intervals.icu.
 *
 * - A line starting with `-` is a Step: `-<duration> <target>`, with an optional
 *   space after the dash. Durations use h, m and s, alone or combined (`1m30s`).
 *   Targets are a percent of FTP (`58%`) or absolute watts (`250w`). A Ramp is
 *   `-<duration> ramp <from>-<to><unit>`.
 * - Any other non-blank line is a label naming the Steps beneath it.
 * - A standalone `Nx` token on a label line (`Sets 10x`, or just `10x`) repeats
 *   the Steps below it until a blank line, the next label or the end of the text.
 *   The rest of the line, if any, becomes the label; `Sets` then `10x` keeps
 *   `Sets`. `5x8 threshold` has no standalone token, so it is a plain label.
 *   Since any label line ends a repeat block, repeats cannot nest.
 */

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

export interface WorkoutStep {
  /** 1-based line of the text the Step was written on. */
  readonly line: number;
  readonly label: string;
  readonly durationSeconds: number;
  readonly target: Target;
  /** Which pass of a repeat block this Step belongs to, or null outside a repeat. */
  readonly repetition: {
    readonly index: number;
    readonly count: number;
  } | null;
}

/** A Workout with its repeat blocks unrolled into a flat list of Steps. */
export interface Workout {
  readonly steps: readonly WorkoutStep[];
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
    `${what} targets (${text}) are not supported: a Step's target is a percent of FTP or watts, like 58% or 250w`;
  if (/^\d+(?:\.\d+)?\s*rpm$/i.test(text)) return unsupportedTarget("Cadence");
  if (/^\d+(?:\.\d+)?\s*(bpm|hr)$/i.test(text))
    return unsupportedTarget("Heart rate");
  if (/^\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*(%|w)$/i.test(text)) {
    return `A range needs the word ramp: write it as ramp ${text.replace(/\s+/g, "")}`;
  }
  const t = /^(\d+(?:\.\d+)?)\s*(%|w)$/i.exec(text);
  if (!t) return `"${text}" is not a target (try 58% or 250w)`;
  return { kind: "steady", value: Number(t[1]), unit: unitOf(t[2]!) };
}

type ParsedStep = Omit<WorkoutStep, "repetition">;

export function parseWorkout(text: string): ParseResult {
  const steps: WorkoutStep[] = [];
  const errors: WorkoutError[] = [];
  let label = "";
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
      return;
    }

    if (!trimmed.startsWith("-")) {
      const repeat = /(^|\s)(\d+)x(?=\s|$)/i.exec(trimmed);
      if (repeat && block && block.steps.length === 0) {
        // A repeat straight after a repeat: say so, and drop the outer one's empty-block error.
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
    const target = parseTarget(parts[2] !== undefined, parts[3]!);
    if (typeof target === "string") {
      errors.push({ line, message: target });
      return;
    }
    const step = { line, label, durationSeconds, target };
    if (block) block.steps.push(step);
    else steps.push({ ...step, repetition: null });
  });
  closeBlock();

  if (steps.length === 0 && errors.length === 0) {
    errors.push({ line: 1, message: "The Workout has no Steps" });
  }
  if (errors.length > 0)
    return { ok: false, errors: errors.sort((a, b) => a.line - b.line) };
  return { ok: true, workout: { steps } };
}

export interface PlannedStep extends WorkoutStep {
  readonly startSeconds: number;
}

/**
 * The planned per-second timeline of a Workout. Each second holds the target at
 * its middle, so a Ramp's samples average to the mean of its ends.
 */
export interface Plan {
  readonly steps: readonly PlannedStep[];
  readonly durationSeconds: number;
  /** Index into steps for each second. */
  readonly stepAt: readonly number[];
  /** Planned watts per second, or null without an FTP. */
  readonly watts: readonly number[] | null;
  /**
   * Planned percent of FTP per second, or null when it cannot be known: without
   * an FTP an absolute-watts Step has no percentage.
   */
  readonly percent: readonly number[] | null;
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
  };
}
