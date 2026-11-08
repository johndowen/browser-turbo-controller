// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/**
 * Text mode support: what the notation editor shows beside the Rider's text.
 * Everything here reads the text; nothing rewrites it. The only functions that
 * produce text are the explicit quick-adds, which append.
 */

import type { Target } from "./workout.js";
import { parseWorkout } from "./workout.js";

export type TokenKind =
  | "label"
  | "dash"
  | "duration"
  | "ramp"
  | "power"
  | "repeat";

/** A highlighted span of a line, as offsets into that line's text. */
export interface TextToken {
  readonly kind: TokenKind;
  readonly start: number;
  readonly end: number;
}

export interface LineReadout {
  /** Duration of the Step, as m:ss or h:mm:ss. */
  readonly time: string;
  /** Watts at the profile FTP, or percent when there is no FTP. */
  readonly power: string;
}

export interface LineAnalysis {
  /** 1-based line number. */
  readonly line: number;
  readonly text: string;
  readonly tokens: readonly TextToken[];
  readonly readout: LineReadout | null;
  readonly error: string | null;
}

function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function powerText(target: Target, ftp: number | null): string {
  const showPercent = target.unit === "%" && ftp === null;
  const show = (v: number) =>
    String(
      Math.round(target.unit === "%" && ftp !== null ? (v * ftp) / 100 : v),
    );
  const unit = showPercent ? "%" : " W";
  const [a, b] =
    target.kind === "ramp"
      ? [target.from, target.to]
      : [target.value, target.value];
  return a === b ? `${show(a)}${unit}` : `${show(a)}-${show(b)}${unit}`;
}

function tokenise(text: string): TextToken[] {
  const at = (
    kind: TokenKind,
    m: RegExpExecArray,
    group: number,
  ): TextToken => {
    const start = m.index + m[0].indexOf(m[group]!);
    return { kind, start, end: start + m[group]!.length };
  };
  const trimmed = text.trim();
  if (trimmed === "") return [];
  const lead = text.length - text.trimStart().length;
  if (trimmed.startsWith("-")) {
    const m = /^(\s*)(-)\s*(\S+)(?:\s+(ramp))?(?:\s+(.+?))?\s*$/i.exec(text);
    if (!m) return [{ kind: "dash", start: lead, end: lead + 1 }];
    const tokens: TextToken[] = [
      { kind: "dash", start: m[1]!.length, end: m[1]!.length + 1 },
    ];
    const durStart = text.indexOf(m[3]!, m[1]!.length + 1);
    tokens.push({
      kind: "duration",
      start: durStart,
      end: durStart + m[3]!.length,
    });
    let from = durStart + m[3]!.length;
    if (m[4] !== undefined) {
      const s = text.toLowerCase().indexOf("ramp", from);
      tokens.push({ kind: "ramp", start: s, end: s + 4 });
      from = s + 4;
    }
    if (m[5] !== undefined) {
      const s = text.indexOf(m[5], from);
      tokens.push({ kind: "power", start: s, end: s + m[5].length });
    }
    return tokens;
  }
  const repeat = /(^|\s)(\d+x)(?=\s|$)/i.exec(text);
  if (!repeat)
    return [{ kind: "label", start: lead, end: lead + trimmed.length }];
  const rep = at("repeat", repeat, 2);
  const tokens: TextToken[] = [];
  const before = text.slice(0, rep.start).trim();
  const after = text.slice(rep.end).trim();
  if (before)
    tokens.push({ kind: "label", start: lead, end: lead + before.length });
  tokens.push(rep);
  if (after) {
    const s = text.indexOf(after, rep.end);
    tokens.push({ kind: "label", start: s, end: s + after.length });
  }
  return tokens;
}

/** One entry per line of the text: its highlighting, readout and error, as the parser reads it. */
export function analyseText(text: string, ftp: number | null): LineAnalysis[] {
  const result = parseWorkout(text);
  const rawLines = text.split(/\r?\n/);
  const errors = new Map<number, string>();
  const readouts = new Map<number, LineReadout>();
  const readoutOf = (step: {
    durationSeconds: number;
    target: Target;
  }): LineReadout => ({
    time: clock(step.durationSeconds),
    power: powerText(step.target, ftp),
  });
  if (result.ok) {
    for (const step of result.workout.steps) {
      if (!readouts.has(step.line)) readouts.set(step.line, readoutOf(step));
    }
  } else {
    for (const e of result.errors)
      if (!errors.has(e.line)) errors.set(e.line, e.message);
    // Steps on valid lines still read, so parse each of them on its own.
    rawLines.forEach((raw, i) => {
      if (errors.has(i + 1) || !raw.trim().startsWith("-")) return;
      const single = parseWorkout(raw);
      const step = single.ok ? single.workout.steps[0] : undefined;
      if (step) readouts.set(i + 1, readoutOf(step));
    });
  }
  return rawLines.map((raw, i) => ({
    line: i + 1,
    text: raw,
    tokens: tokenise(raw),
    readout: readouts.get(i + 1) ?? null,
    error: errors.get(i + 1) ?? null,
  }));
}

export interface Suggestion {
  /** The chip's text, which is also what it inserts. */
  readonly label: string;
  /** Offset in the line where the typed fragment starts; the chip replaces from here to the caret. */
  readonly replaceFrom: number;
}

const DURATIONS = ["30s", "1m", "5m", "10m", "20m"];

function powers(ftp: number | null): string[] {
  const common = ["55%", "75%", "90%", "105%", "120%", "ramp 30-80%"];
  return ftp === null ? common : [...common, `${Math.round(ftp * 0.75)}w`];
}

/** Chips for the fragment before the caret: a duration after the dash, then a power. */
export function suggestAt(
  line: string,
  caret: number,
  ftp: number | null,
): Suggestion[] {
  const before = line.slice(0, caret);
  const duration = /^\s*-\s*(\S*)$/.exec(before);
  if (duration) {
    const typed = duration[1]!;
    const from = before.length - typed.length;
    if (typed === "")
      return DURATIONS.map((label) => ({ label, replaceFrom: from }));
    if (/^\d+$/.test(typed))
      return ["s", "m"].map((u) => ({ label: typed + u, replaceFrom: from }));
    return [];
  }
  const power = /^\s*-\s*(?:\d+h)?(?:\d+m)?(?:\d+s)?\s+(\S*)$/i.exec(before);
  if (power && /^\s*-\s*\S/.test(before) && !/^\s*-\s*\s/.test(before)) {
    const typed = power[1]!;
    const from = before.length - typed.length;
    if (typed === "")
      return powers(ftp).map((label) => ({ label, replaceFrom: from }));
    if (/^\d+$/.test(typed))
      return ["%", "w"].map((u) => ({ label: typed + u, replaceFrom: from }));
  }
  return [];
}

export type QuickAdd = "step" | "ramp" | "repeat" | "warmup" | "cooldown";

const SNIPPETS: Record<QuickAdd, string> = {
  step: "-5m 60%",
  ramp: "-5m ramp 60-80%",
  repeat: "Intervals 5x\n-1m 110%\n-1m 55%",
  warmup: "Warmup\n-10m ramp 40-70%",
  cooldown: "Cooldown\n-5m ramp 70-40%",
};

/**
 * The text with a snippet appended after what the Rider typed, which is left
 * exactly as it was. `line` is where the added text starts.
 */
export function quickAddText(
  text: string,
  kind: QuickAdd,
): { text: string; line: number } {
  const snippet = SNIPPETS[kind];
  if (text === "") return { text: `${snippet}\n`, line: 1 };
  let joined = text.endsWith("\n") ? text : `${text}\n`;
  const parsed = parseWorkout(text);
  const lastStep = parsed.ok
    ? parsed.workout.steps[parsed.workout.steps.length - 1]
    : undefined;
  const needsGap =
    kind === "step" || kind === "ramp" ? lastStep?.repetition != null : true;
  if (needsGap && !joined.endsWith("\n\n")) joined += "\n";
  return { text: `${joined}${snippet}\n`, line: joined.split("\n").length };
}
