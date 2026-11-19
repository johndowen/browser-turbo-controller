import { COACH_PHRASES, type CoachStyle } from "./coachPhrases.js";

export interface CoachClipLine {
  readonly id: string;
  readonly text: string;
}

export function coachClipId(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++)
    h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}${text.length.toString(36)}`;
}

export function coachClipLines(style: CoachStyle): CoachClipLine[] {
  return COACH_PHRASES[style].map((text) => ({ id: coachClipId(text), text }));
}

export function coachClipPath(text: string): string {
  return `coach/${coachClipId(text)}.mp3`;
}
