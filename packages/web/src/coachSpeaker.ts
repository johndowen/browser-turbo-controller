import { type CoachCue, coachHeadsUp, type RideState } from "@turbo/core";

export interface CoachVoice {
  speak(text: string, volume: number, onDone: (ok: boolean) => void): void;
  cancel(): void;
}

export interface CoachMusic {
  duckMusic(ducked: boolean): void;
}

export interface CoachInput {
  readonly on: boolean;
  readonly volume: number;
  readonly state: RideState | null;
  readonly over: boolean;
}

export function createCoachSpeaker(
  voice: CoachVoice,
  music: CoachMusic,
  onBlocked: () => void = () => undefined,
) {
  const announced = new Set<number>();
  let speaking = false;
  const finish = (ok = true) => {
    if (!ok) onBlocked();
    if (!speaking) return;
    speaking = false;
    music.duckMusic(false);
  };
  return {
    tick(input: CoachInput): CoachCue | null {
      const { state } = input;
      if (!input.on || input.over || !state || state.phase !== "riding") {
        if (speaking) {
          voice.cancel();
          finish();
        }
        return null;
      }
      if (speaking) return null;
      const cue = coachHeadsUp(state, announced);
      if (!cue) return null;
      announced.add(cue.stepIndex);
      speaking = true;
      music.duckMusic(true);
      voice.speak(cue.text, input.volume, finish);
      return cue;
    },
    stop() {
      voice.cancel();
      finish();
    },
  };
}

export function browserVoice(): CoachVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window))
    return null;
  const synth = window.speechSynthesis;
  return {
    speak(text, volume, onDone) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.volume = volume;
      utterance.onend = () => onDone(true);
      utterance.onerror = (e) =>
        onDone(
          e.error !== "not-allowed" && e.error !== "synthesis-unavailable",
        );
      synth.speak(utterance);
    },
    cancel() {
      synth.cancel();
    },
  };
}
