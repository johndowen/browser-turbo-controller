import {
  afterCue,
  type CoachCue,
  type CoachStyle,
  coachCue,
  newCoachHistory,
  type RideState,
} from "@turbo/core";
import type { CoachDelivery, CoachLogEntry } from "./coachLog.js";

export interface CoachVoice {
  speak(
    text: string,
    volume: number,
    onDone: (ok: boolean) => void,
    report?: (delivery: CoachDelivery) => void,
  ): void;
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
  readonly thresholdHeartRate?: number | null;
  readonly coachStyle?: CoachStyle;
}

export interface CoachLogSink {
  record(entry: CoachLogEntry, replace: boolean): void;
}

export function createCoachSpeaker(
  voice: CoachVoice,
  music: CoachMusic,
  onBlocked: () => void = () => undefined,
  log: CoachLogSink | null = null,
) {
  let history = newCoachHistory();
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
      const cue = coachCue(
        state,
        history,
        input.thresholdHeartRate ?? null,
        input.coachStyle,
      );
      if (!cue) return null;
      if (cue.silent) {
        history = afterCue(history, cue, state.workoutSeconds);
        log?.record(
          {
            voice: "none",
            clip: "missing",
            seconds: state.workoutSeconds,
            text: "",
            tone: input.coachStyle ?? null,
            kind: cue.kind,
            silent: true,
          },
          false,
        );
        return null;
      }
      history = afterCue(history, cue, state.workoutSeconds);
      speaking = true;
      music.duckMusic(true);
      let recorded = false;
      const report = (delivery: CoachDelivery) => {
        log?.record(
          {
            ...delivery,
            seconds: state.workoutSeconds,
            text: cue.text,
            tone: input.coachStyle ?? null,
            kind: cue.kind,
          },
          recorded,
        );
        recorded = true;
      };
      voice.speak(cue.text, input.volume, finish, report);
      if (!recorded) report({ voice: "built-in", clip: "missing" });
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
    speak(text, volume, onDone, report) {
      report?.({ voice: "built-in", clip: "missing" });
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
