import { COACH_LINES, type CoachLineKind } from "./coachPhrases.js";

export type TalkLevel = "quiet" | "normal" | "chatty";

export const TALK_LEVELS: readonly TalkLevel[] = ["quiet", "normal", "chatty"];

export type WrittenWhen =
  | { readonly kind: "start" }
  | { readonly kind: "halfway" }
  | { readonly kind: "after"; readonly seconds: number }
  | { readonly kind: "before"; readonly seconds: number }
  | { readonly kind: "every"; readonly seconds: number };

export type WrittenSay =
  | { readonly kind: "words"; readonly text: string }
  | { readonly kind: "stock"; readonly line: CoachLineKind };

export interface WrittenCue {
  readonly when: WrittenWhen;
  readonly say: WrittenSay;
}

export interface StepCoach {
  readonly cues: readonly WrittenCue[];
  readonly talk: TalkLevel | null;
}

export type CoachLine =
  | { readonly kind: "cue"; readonly cue: WrittenCue }
  | { readonly kind: "talk"; readonly talk: TalkLevel };

export const COACH_LINE_MARK = ">";

const isStockLine = (name: string): name is CoachLineKind =>
  Object.hasOwn(COACH_LINES, name);

const isTalk = (name: string): name is TalkLevel =>
  TALK_LEVELS.some((level) => level === name);

function seconds(text: string): number | null {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(text);
  if (!m || text === "") return null;
  const total =
    Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return total > 0 ? total : null;
}

function parseSay(text: string): WrittenSay | string {
  const rest = text.trim();
  if (rest === "")
    return 'Say what the Coach says: put the words in quotes, like "Go!", or name a stock line, like lastTen';
  const quoted = /^"([^"]*)"$/.exec(rest);
  if (quoted) {
    const words = (quoted[1] ?? "").trim();
    return words === ""
      ? "The Coach's words are empty: write something between the quotes"
      : { kind: "words", text: words };
  }
  if (rest.startsWith('"'))
    return `The Coach's words need a closing quote: ${rest}`;
  if (isStockLine(rest)) return { kind: "stock", line: rest };
  return `"${rest}" is not a stock Coach line: put your own words in quotes, like "Go!"`;
}

const WHEN_HELP =
  "write start, halfway, after 30s, before 30s or every 1m, then what the Coach says";

export function parseCoachLine(raw: string): CoachLine | string {
  const body = raw.replace(/^>\s*/, "").trim();
  const talk = /^talk\s+(\S+)$/i.exec(body);
  if (talk) {
    const level = (talk[1] ?? "").toLowerCase();
    return isTalk(level)
      ? { kind: "talk", talk: level }
      : `"${talk[1]}" is not a talkativeness level: write talk quiet, talk normal or talk chatty`;
  }
  const word = /^(\S+)\s*(.*)$/.exec(body);
  const head = (word?.[1] ?? "").toLowerCase();
  const tail = word?.[2] ?? "";
  if (head === "start" || head === "halfway") {
    const said = parseSay(tail);
    return typeof said === "string"
      ? said
      : { kind: "cue", cue: { when: { kind: head }, say: said } };
  }
  if (head === "after" || head === "before" || head === "every") {
    const parts = /^(\S+)\s*(.*)$/.exec(tail);
    const amount = parts ? seconds(parts[1] ?? "") : null;
    if (amount === null)
      return `${head} needs a time like 30s or 1m30s: ${WHEN_HELP}`;
    const said = parseSay(parts?.[2] ?? "");
    return typeof said === "string"
      ? said
      : {
          kind: "cue",
          cue: { when: { kind: head, seconds: amount }, say: said },
        };
  }
  return `"${body}" is not a Coach line: ${WHEN_HELP}, or talk quiet, talk normal or talk chatty`;
}

function formatDuration(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h ? `${h}h` : ""}${m ? `${m}m` : ""}${s ? `${s}s` : ""}`;
}

function formatCue(cue: WrittenCue): string {
  const when =
    cue.when.kind === "start" || cue.when.kind === "halfway"
      ? cue.when.kind
      : `${cue.when.kind} ${formatDuration(cue.when.seconds)}`;
  const say = cue.say.kind === "words" ? `"${cue.say.text}"` : cue.say.line;
  return `${COACH_LINE_MARK} ${when} ${say}`;
}

export function formatCoachLines(
  coach: StepCoach | undefined,
  talk: TalkLevel | null = coach?.talk ?? null,
): string[] {
  const lines: string[] = [];
  if (talk) lines.push(`${COACH_LINE_MARK} talk ${talk}`);
  for (const cue of coach?.cues ?? []) lines.push(formatCue(cue));
  return lines;
}

export function writtenTimes(
  cue: WrittenCue,
  start: number,
  duration: number,
): number[] {
  const end = start + duration;
  const { when } = cue;
  switch (when.kind) {
    case "start":
      return [start];
    case "halfway":
      return [start + Math.floor(duration / 2)];
    case "after":
      return when.seconds < duration ? [start + when.seconds] : [];
    case "before":
      return when.seconds < duration ? [end - when.seconds] : [];
    case "every": {
      const times: number[] = [];
      for (let t = start + when.seconds; t < end; t += when.seconds)
        times.push(t);
      return times;
    }
  }
}
